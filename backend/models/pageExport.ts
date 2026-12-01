import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import * as cheerio from 'cheerio'
import { CustomError } from '../helpers/common.ts'
import { detectImageMime } from '../helpers/images.ts'
import { EXPORT_CSS } from '../helpers/pageExportStyles.ts'
import { fetchPublic } from '../helpers/publicFetch.ts'

/**
 * Page export
 *
 * A page as a file to take away — a PDF, or a Word document — holding its title and its content and
 * nothing of the wiki around it: no header, sidebar, contents or comments.
 *
 * Made from the page's STORED render, the HTML the reading view shows, rather than from its source:
 * that is the one form every editor produces, and what was sanitized against its author's
 * permissions. It is loaded into the headless browser the Puppeteer extension provides — the same one
 * server-side rendering drives — with JavaScript off and every request it makes answered here:
 *
 *  - the page itself, from memory;
 *  - a file of this wiki (`/_files/…`) through the `readOwnFile` the caller hands in, which is where
 *    the READER'S access is applied — a picture they could not open in the wiki is missing from the
 *    file too;
 *  - the app's own fonts (`/_assets/fonts/…`), from the disk;
 *  - an image anywhere else through `fetchPublic`, so the public internet only, the way every other
 *    URL an author wrote is fetched;
 *  - everything else, refused.
 *
 * A PDF is what Chromium prints. A Word document is the same cleaned HTML handed to pandoc, with every
 * picture inlined as a `data:` URI first — the drawings rasterised by Chromium, since pandoc cannot
 * draw an SVG into a document — and everything else that could name a file or a URL taken out, so
 * that pandoc reads nothing but its input (see `forPandoc`).
 *
 * Blocks are custom elements drawn by scripts, and the page is loaded without any, so a block comes
 * out the way it does for a reader with JavaScript off — except a diagram. Mermaid is drawn by the
 * `block-diagram` component itself, in a page of its own that holds nothing but that component and
 * the diagram sources (see `drawDiagrams`), and what it draws is put into the page as an SVG.
 */

/** The formats a page can be exported to. */
export const EXPORT_FORMATS = ['pdf', 'docx'] as const
export type ExportFormat = (typeof EXPORT_FORMATS)[number]

/** The content type each format is sent with, and the extension of the file. */
export const EXPORT_FILE_TYPES: Record<ExportFormat, { mimeType: string; extension: string }> = {
  pdf: { mimeType: 'application/pdf', extension: 'pdf' },
  docx: {
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: 'docx'
  }
}

/** How many exports run at once on this instance. Each holds a browser tab, and a Word one a pandoc. */
const MAX_RUNNING = 2

/** How many more may wait for one of those, before an export is refused as busy rather than queued. */
const MAX_WAITING = 8

/** How long one export gets, waiting excluded, in milliseconds. */
const EXPORT_TIMEOUT = 90_000

/** The largest single file — a picture, a font — that goes into an export, in bytes. */
export const EXPORT_RESOURCE_LIMIT = 25 * 1024 * 1024

/** How long fetching a picture from elsewhere gets, in milliseconds. */
const REMOTE_TIMEOUT = 20_000

/** How long the diagrams of one page get to be drawn, all together, in milliseconds. */
const DIAGRAM_TIMEOUT = 20_000

/** How long pandoc gets, in milliseconds. */
const PANDOC_TIMEOUT = 60_000

/** The largest document pandoc may write, in bytes, past which it is stopped. */
const PANDOC_OUTPUT_LIMIT = 200 * 1024 * 1024

/** Port 9 on the loopback (discard), where nothing answers: see `runPandoc`. */
const DEAD_PROXY = 'http://127.0.0.1:9'

/** How long the browser is kept open after the last export, for the next one, in milliseconds. */
const BROWSER_IDLE = 60_000

/**
 * Where the diagram page is loaded from. A name that cannot exist (`.invalid`, RFC 2606), every
 * request to which is answered here: its own shell, the compiled block, and the app's fonts.
 */
const DIAGRAM_ORIGIN = 'http://diagrams.export.invalid'

/**
 * The summary of a `<details>` that is a page's discussion copied into its body rather than its
 * content — `💬 Comments (12)` — which an export leaves out the way it leaves out the comments
 * panel. Written by a comment sync that keeps a page's wiki comments in its markdown.
 */
const DISCUSSION_SUMMARY = /^💬\s*Comments\s*\(\d+\)/u

/** Elements that are interactive, embedded or executable, none of which means anything on paper. */
const DROPPED_ELEMENTS =
  'script, noscript, iframe, object, embed, form, button, input, select, textarea, link, meta, .line-numbers-rows'

/** Picture types pandoc embeds as they are. Anything else is drawn by Chromium and embedded as PNG. */
const RASTER_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif'])

/** A file that went into an export: its bytes and what they are. */
export interface ExportResource {
  body: Buffer
  type: string
}

export interface ExportJob {
  format: ExportFormat
  title: string
  /** The page's stored render. */
  render: string
  /** The page's own address, absolute: what its relative links resolve against. */
  pageUrl: string
  /**
   * A file of this wiki that the page points at, read as the reader may read it, or null where they
   * may not — or where the URL is not one this answers for. Only ever handed this wiki's own URLs.
   */
  readOwnFile: (url: URL) => Promise<ExportResource | null>
}

/** A diagram found in the page, to be drawn. */
interface DiagramSource {
  source: string
  caption: string
  align: string
}

class PageExport {
  private browserPromise: Promise<any> | null = null
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private running = 0
  private waiting: Array<() => void> = []

  /**
   * Refuse when this instance cannot produce the format at all.
   *
   * Asked before an export joins the queue, so that a missing extension is said plainly rather than as
   * a failure halfway through. Both are extensions: Puppeteer for any export, pandoc for Word.
   */
  async ensureCanExport(format: ExportFormat): Promise<void> {
    if (!(await WIKI.models.rendering.isAvailable())) {
      throw new CustomError(
        'exportPuppeteerMissing',
        'Exporting a page needs the Puppeteer extension, which is not installed on this server.',
        503
      )
    }
    if (format === 'docx') {
      const pandoc = WIKI.models.extensions.getDefinition('pandoc')
      if (!pandoc || !(await WIKI.models.extensions.isInstalled(pandoc))) {
        throw new CustomError(
          'exportPandocMissing',
          'Exporting a page to Word needs the Pandoc extension, which is not installed on this server.',
          503
        )
      }
    }
  }

  /**
   * Export one page.
   *
   * @returns The file's bytes, of the format's `EXPORT_FILE_TYPES` type
   */
  async exportPage(job: ExportJob): Promise<Buffer> {
    await this.ensureCanExport(job.format)
    return this.inTurn(() => this.run(job))
  }

  /**
   * Run `fn` once fewer than `MAX_RUNNING` exports are, or refuse when too many are already waiting.
   *
   * A cap rather than a browser per request: each export holds a tab of the one browser, and a page
   * full of pictures takes a few hundred megabytes while it is printed. The rate limit on the route
   * keeps one reader from filling this; the cap keeps all of them together from filling the server.
   */
  private async inTurn<T>(fn: () => Promise<T>): Promise<T> {
    if (this.running >= MAX_RUNNING) {
      if (this.waiting.length >= MAX_WAITING) {
        throw new CustomError(
          'exportBusy',
          'The server is busy exporting other pages. Try again in a minute.',
          503
        )
      }
      await new Promise<void>((resolve) => this.waiting.push(resolve))
    }
    this.running++
    this.cancelIdleClose()
    try {
      return await fn()
    } finally {
      this.running--
      const next = this.waiting.shift()
      if (next) {
        next()
      } else if (this.running < 1) {
        this.scheduleIdleClose()
      }
    }
  }

  /**
   * One export, in a browser context of its own, closed afterwards whatever happened — and closed
   * early when it runs out of time, which is what stops whatever it was still waiting on.
   */
  private async run(job: ExportJob): Promise<Buffer> {
    const browser = await this.browser()
    const context = await browser.createBrowserContext()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      context.close().catch(() => {})
    }, EXPORT_TIMEOUT)
    try {
      return await this.produce(context, job)
    } catch (err: any) {
      if (timedOut) {
        throw new CustomError(
          'exportTimeout',
          `Exporting this page did not finish within ${EXPORT_TIMEOUT / 1000} seconds.`,
          504
        )
      }
      throw err
    } finally {
      clearTimeout(timer)
      await context.close().catch(() => {})
    }
  }

  private async produce(context: any, job: ExportJob): Promise<Buffer> {
    const $ = prepareRender(job.render, job.pageUrl)
    const diagrams = collectDiagrams($)
    if (diagrams.length > 0) {
      const drawings = await this.drawDiagrams(context, diagrams)
      placeDiagrams($, diagrams, drawings)
    }

    const pageOrigin = new URL(job.pageUrl).origin
    const cache = new Map<string, ExportResource>()
    const page = await context.newPage()
    await page.setJavaScriptEnabled(false)
    // -> A4 at 96 dpi, doubled, so that what Chromium rasterises for a Word document is sharp
    await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 2 })
    await page.setRequestInterception(true)
    const ctx = { html: documentHtml(job.title, $.html()), served: false, pageOrigin, job, cache }
    page.on('request', (request: any) => {
      void this.answer(request, ctx)
    })
    await page.goto(job.pageUrl, { waitUntil: 'networkidle0', timeout: 60_000 })
    /*
      A picture that could not be had -- missing, refused, or not this reader's to see -- is taken out
      rather than printed as a broken image, its alt text kept in its place so that what the author
      wrote does not silently disappear. Serialized and run in the export page.
    */
    await page.evaluate(() => {
      const document = (globalThis as any).document
      for (const img of document.querySelectorAll('main.export img')) {
        if (img.complete && img.naturalWidth > 0) {
          continue
        }
        const alt = (img.getAttribute('alt') ?? '').trim()
        if (alt) {
          const note = document.createElement('em')
          note.className = 'export-missing'
          note.textContent = alt
          img.replaceWith(note)
        } else {
          img.remove()
        }
      }
    })

    if (job.format === 'pdf') {
      return Buffer.from(
        await page.pdf({
          printBackground: true,
          preferCSSPageSize: true,
          displayHeaderFooter: false,
          outline: true,
          tagged: true,
          timeout: 60_000
        })
      )
    }
    return this.toDocx(page, job.title, cache)
  }

  /**
   * Answer one request the export page makes. See the model's comment for what is answered and how.
   */
  private async answer(
    request: any,
    ctx: {
      html: string
      /** Whether the page itself has been handed over: the one navigation it is allowed. */
      served: boolean
      pageOrigin: string
      job: ExportJob
      cache: Map<string, ExportResource>
    }
  ): Promise<void> {
    const url = request.url()
    try {
      /*
        The page itself, at its own address so that its links and pictures resolve the way they do in
        the wiki. Matched as the first navigation rather than by URL, which Chromium normalises; any
        later one -- nothing in a script-free page should start one -- goes nowhere.
      */
      if (request.isNavigationRequest()) {
        if (ctx.served) {
          await request.abort()
          return
        }
        ctx.served = true
        await request.respond({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: ctx.html
        })
        return
      }
      if (url.startsWith('data:')) {
        await request.continue()
        return
      }
      if (request.method() !== 'GET' || !['image', 'font'].includes(request.resourceType())) {
        await request.abort()
        return
      }
      let resource = ctx.cache.get(url)
      if (!resource) {
        resource = (await this.fetchResource(new URL(url), ctx.pageOrigin, ctx.job)) ?? undefined
        if (resource) {
          ctx.cache.set(url, resource)
        }
      }
      if (!resource) {
        await request.abort()
        return
      }
      await request.respond({ status: 200, contentType: resource.type, body: resource.body })
    } catch (err: any) {
      WIKI.logger.debug(`Page export: left out ${url.slice(0, 200)}: ${err.message}`)
      await request.abort().catch(() => {})
    }
  }

  private async fetchResource(
    url: URL,
    pageOrigin: string,
    job: ExportJob
  ): Promise<ExportResource | null> {
    if (url.origin === pageOrigin) {
      return url.pathname.startsWith('/_assets/fonts/')
        ? readAppFont(url.pathname)
        : job.readOwnFile(url)
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return null
    }
    const body = await fetchPublic(url.href, {
      limit: EXPORT_RESOURCE_LIMIT,
      timeout: REMOTE_TIMEOUT,
      allow: WIKI.models.security.privateFetchAllowList()
    })
    // -> Whatever the sender says it is, only a picture is taken, and the bytes say which
    const type = detectImageMime(body) ?? (looksLikeSvg(body) ? 'image/svg+xml' : null)
    return type ? { body, type } : null
  }

  /**
   * Draw the page's diagrams with the wiki's own `block-diagram`, in a page of their own.
   *
   * The component is the one the reading view draws with, so a diagram comes out the same, in the
   * same Mermaid. Its page runs scripts — the component's and Mermaid's — so it is given nothing but
   * the sources as text, and every request it makes other than for the compiled block and the fonts
   * is refused. `securityLevel: strict` in the component escapes any HTML in a label.
   *
   * @returns One SVG per source, in order, or null for one that could not be drawn
   */
  private async drawDiagrams(context: any, diagrams: DiagramSource[]): Promise<(string | null)[]> {
    const page = await context.newPage()
    try {
      await page.setRequestInterception(true)
      page.on('request', (request: any) => {
        void answerDiagramPage(request)
      })
      await page.goto(`${DIAGRAM_ORIGIN}/`, { waitUntil: 'load', timeout: DIAGRAM_TIMEOUT })
      await page.waitForFunction("Boolean(customElements.get('block-diagram'))", {
        timeout: DIAGRAM_TIMEOUT
      })
      // -> This callback is serialized and runs in the diagram page
      return await page.evaluate(
        async (sources: string[], timeout: number) => {
          const document = (globalThis as any).document
          // -> Mermaid sizes its boxes by measuring the labels, so the font has to be there first
          await Promise.all([
            document.fonts.load('400 16px Roboto'),
            document.fonts.load('500 16px Roboto')
          ])
          const deadline = Date.now() + timeout
          const drawings: (string | null)[] = []
          for (const source of sources) {
            const block = document.createElement('block-diagram')
            block.setAttribute('theme', 'default')
            const fence = document.createElement('pre')
            fence.textContent = source
            block.append(fence)
            document.body.append(block)
            let svg: string | null = null
            while (Date.now() < deadline) {
              const drawn = block.shadowRoot?.querySelector('svg')
              if (drawn) {
                svg = drawn.outerHTML
                break
              }
              if (block.shadowRoot?.querySelector('.error')) {
                break
              }
              await new Promise((resolve) => setTimeout(resolve, 50))
            }
            drawings.push(svg)
            block.remove()
          }
          return drawings
        },
        diagrams.map((d) => d.source),
        DIAGRAM_TIMEOUT
      )
    } catch (err: any) {
      WIKI.logger.warn(`Page export: could not draw diagrams: ${err.message}`)
      return diagrams.map(() => null)
    } finally {
      await page.close().catch(() => {})
    }
  }

  /**
   * The page as a Word document.
   *
   * Every picture goes in as a `data:` URI: a raster one as it was fetched, anything else — an SVG,
   * a WebP, a diagram — as a PNG of what Chromium drew. That leaves pandoc nothing to fetch, which
   * matters: the HTML came from an author, and pandoc follows an image's URL or path itself, from the
   * server — a file off its disk, or a request to wherever the URL points. See `forPandoc`.
   */
  private async toDocx(page: any, title: string, cache: Map<string, ExportResource>) {
    const items: Array<{
      id: string
      kind: 'img' | 'drawing'
      src?: string
      loaded?: boolean
      width: number
      height: number
    }> = await page.evaluate(() => {
      // -> Serialized and run in the export page, where `globalThis` is the window
      const document = (globalThis as any).document
      const root = document.querySelector('main.export')
      /*
        The title as Word's own Title paragraph rather than a first heading. pandoc takes the
        document's <title> for the file's properties only, so it is said in the body, with the style
        named the way pandoc reads one from HTML.
      */
      const heading = root.querySelector('h1.export-title')
      if (heading) {
        const title = document.createElement('div')
        title.setAttribute('data-custom-style', 'Title')
        const text = document.createElement('p')
        text.textContent = heading.textContent
        title.append(text)
        heading.replaceWith(title)
      }
      const found: any[] = []
      root.querySelectorAll('img').forEach((img: any, i: number) => {
        const box = img.getBoundingClientRect()
        img.setAttribute('data-export-id', `i${i}`)
        found.push({
          id: `i${i}`,
          kind: 'img',
          src: img.currentSrc || img.src,
          loaded: img.complete && img.naturalWidth > 0,
          width: Math.round(box.width),
          height: Math.round(box.height)
        })
      })
      // -> The outermost drawing only: an SVG inside a diagram is part of that diagram's picture
      ;[...root.querySelectorAll('.export-diagram, svg')]
        .filter((el: any) => !el.parentElement?.closest('.export-diagram, svg'))
        .forEach((el: any, i: number) => {
          const box = el.getBoundingClientRect()
          el.setAttribute('data-export-id', `d${i}`)
          found.push({
            id: `d${i}`,
            kind: 'drawing',
            width: Math.round(box.width),
            height: Math.round(box.height)
          })
        })
      return found
    })

    const pictures = new Map<string, { src: string; width: number } | null>()
    for (const item of items) {
      if (item.kind === 'img') {
        if (!item.loaded) {
          pictures.set(item.id, null)
          continue
        }
        const fetched = item.src ? cache.get(item.src) : undefined
        if (fetched && RASTER_TYPES.has(fetched.type)) {
          pictures.set(item.id, {
            src: `data:${fetched.type};base64,${fetched.body.toString('base64')}`,
            width: item.width
          })
          continue
        }
      }
      if (!item.width || !item.height) {
        pictures.set(item.id, null)
        continue
      }
      const element = await page.$(`[data-export-id="${item.id}"]`)
      const shot = element ? await element.screenshot({ encoding: 'base64' }) : null
      pictures.set(
        item.id,
        shot ? { src: `data:image/png;base64,${shot}`, width: item.width } : null
      )
    }

    const body: string = await page.evaluate(
      () => (globalThis as any).document.querySelector('main.export').innerHTML
    )
    const $ = cheerio.load(body, null, false)
    $('[data-export-id]').each((_i, el) => {
      const picture = pictures.get($(el).attr('data-export-id') ?? '')
      if (!picture) {
        $(el).remove()
        return
      }
      const img = $('<img>')
        .attr('src', picture.src)
        .attr('alt', $(el).attr('alt') ?? '')
      if (picture.width) {
        img.attr('width', String(picture.width))
      }
      $(el).replaceWith(img)
    })
    forPandoc($)

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body>${$.html()}</body></html>`
    return runPandoc(['--from=html', '--to=docx', '--output=-'], html)
  }

  /** The browser, launched on first use and shared by every export running on this instance. */
  private browser(): Promise<any> {
    if (!this.browserPromise) {
      this.browserPromise = launchBrowser()
        .then((browser) => {
          browser.on('disconnected', () => {
            this.browserPromise = null
          })
          return browser
        })
        .catch((err: any) => {
          this.browserPromise = null
          throw err
        })
    }
    return this.browserPromise
  }

  private cancelIdleClose(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
  }

  /**
   * Close the browser once nothing has needed it for a while. A browser holds a hundred megabytes or
   * more doing nothing, and exports come in ones and twos, not as a steady stream.
   */
  private scheduleIdleClose(): void {
    this.cancelIdleClose()
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null
      const closing = this.browserPromise
      this.browserPromise = null
      closing?.then((browser) => browser.close()).catch(() => {})
    }, BROWSER_IDLE)
    this.idleTimer.unref?.()
  }
}

/**
 * Launch the headless browser the Puppeteer extension installed, the way the renderer does.
 */
async function launchBrowser(): Promise<any> {
  // -> Held in a variable because Puppeteer is not a declared dependency: see `models/rendering.ts`
  const specifier = 'puppeteer'
  let puppeteer: any
  try {
    ;({ default: puppeteer } = await import(specifier))
  } catch (err: any) {
    WIKI.models.extensions.noteLoadFailure(specifier)
    throw new CustomError(
      'exportPuppeteerMissing',
      `Could not load the Puppeteer extension: ${err.message}`,
      503
    )
  }
  return puppeteer.launch({
    headless: 'shell',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none']
  })
}

/**
 * The render, made ready for paper: what cannot be printed taken out, collapsed sections opened, and
 * every link made absolute, so that it still leads into the wiki from a file sitting anywhere.
 */
function prepareRender(render: string, pageUrl: string): cheerio.CheerioAPI {
  const $ = cheerio.load(render, null, false)
  $(DROPPED_ELEMENTS).remove()
  $('details').each((_i, el) => {
    const summary = $(el).children('summary').first().text().trim()
    if (DISCUSSION_SUMMARY.test(summary)) {
      $(el).remove()
    } else {
      $(el).attr('open', '')
    }
  })
  // -> Chromium does not load a lazy picture that is never scrolled to, and nothing scrolls here
  $('[loading]').removeAttr('loading')
  $('a[href]').each((_i, el) => {
    const href = $(el).attr('href') ?? ''
    if (href.startsWith('#')) {
      return
    }
    try {
      const target = new URL(href, pageUrl)
      if (['http:', 'https:', 'mailto:', 'tel:'].includes(target.protocol)) {
        $(el).attr('href', target.href)
      } else {
        $(el).removeAttr('href')
      }
    } catch {
      $(el).removeAttr('href')
    }
  })
  return $
}

/**
 * Find the diagrams in the render and leave a placeholder where each one was.
 *
 * A `block-diagram` is one, and so is a bare mermaid fence outside one: the reading view leaves the
 * latter as source, but on paper a drawing is the more useful of the two.
 */
function collectDiagrams($: cheerio.CheerioAPI): DiagramSource[] {
  const diagrams: DiagramSource[] = []
  const placeholder = (i: number) => `<div data-export-diagram="${i}"></div>`
  $('block-diagram').each((_i, el) => {
    const block = $(el)
    const fence = block.find('pre').first()
    diagrams.push({
      source: (fence.length > 0 ? fence.text() : block.text()).trim(),
      caption: block.attr('caption') ?? '',
      align: block.attr('align') ?? 'left'
    })
    block.replaceWith(placeholder(diagrams.length - 1))
  })
  $('pre.codeblock-mermaid').each((_i, el) => {
    diagrams.push({ source: $(el).text().trim(), caption: '', align: 'left' })
    $(el).replaceWith(placeholder(diagrams.length - 1))
  })
  return diagrams
}

/**
 * Put each drawing where its diagram was — or, where it could not be drawn, the source back as code,
 * so that nothing the author wrote goes missing from the file.
 */
function placeDiagrams(
  $: cheerio.CheerioAPI,
  diagrams: DiagramSource[],
  drawings: (string | null)[]
): void {
  $('[data-export-diagram]').each((_i, el) => {
    const index = Number($(el).attr('data-export-diagram'))
    const diagram = diagrams[index]
    const svg = drawings[index]
    if (!diagram) {
      $(el).remove()
      return
    }
    if (!svg) {
      $(el).replaceWith(`<pre><code>${escapeHtml(diagram.source)}</code></pre>`)
      return
    }
    const caption = diagram.caption
      ? `<div class="export-diagram-caption">${escapeHtml(diagram.caption)}</div>`
      : ''
    const align = diagram.align === 'center' ? ' is-center' : ''
    $(el).replaceWith(`<div class="export-diagram${align}">${svg}${caption}</div>`)
  })
}

function documentHtml(title: string, body: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${EXPORT_CSS}</style></head><body><main class="export"><h1 class="export-title">${escapeHtml(title)}</h1>${body}</main></body></html>`
}

/**
 * Answer a request of the diagram page: its shell, the compiled blocks — the built-in ones only, from
 * `blocks/compiled`, never one a site imported — and the app's fonts. Nothing else.
 */
async function answerDiagramPage(request: any): Promise<void> {
  try {
    const url = new URL(request.url())
    if (url.origin === DIAGRAM_ORIGIN && request.method() === 'GET') {
      if (url.pathname === '/') {
        await request.respond({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: `<!doctype html><html><head><meta charset="utf-8"><style>${EXPORT_CSS}</style><script type="module" src="/_blocks/block-diagram.js"></script></head><body><main class="export"></main></body></html>`
        })
        return
      }
      const block = /^\/_blocks\/([\w-]+\.js)$/.exec(url.pathname)
      if (block) {
        const body = await fs.readFile(path.join(WIKI.ROOTPATH, 'blocks/compiled', block[1]))
        await request.respond({ status: 200, contentType: 'text/javascript', body })
        return
      }
      if (url.pathname.startsWith('/_assets/fonts/')) {
        const font = await readAppFont(url.pathname)
        if (font) {
          await request.respond({ status: 200, contentType: font.type, body: font.body })
          return
        }
      }
    }
    await request.abort()
  } catch {
    await request.abort().catch(() => {})
  }
}

/** One of the app's own font files, from where the app serves them, or null. */
async function readAppFont(pathname: string): Promise<ExportResource | null> {
  const fontsRoot = path.join(WIKI.ROOTPATH, 'assets/_assets/fonts')
  const file = path.resolve(fontsRoot, decodeURIComponent(pathname.slice('/_assets/fonts/'.length)))
  if (!file.startsWith(`${fontsRoot}${path.sep}`) || !file.endsWith('.woff2')) {
    return null
  }
  try {
    return { body: await fs.readFile(file), type: 'font/woff2' }
  } catch {
    return null
  }
}

/**
 * Leave nothing in the HTML that pandoc would fetch: every picture an inline PNG, JPEG or GIF, and no
 * other element or attribute that names a file or a URL.
 *
 * pandoc's own `--sandbox` would be the simpler guarantee, but the pandoc Debian packages (3.1, which
 * the official image installs) cannot write a Word document in it at all — its reference document is
 * among the files the sandbox keeps it from reading. So this is an allow-list instead, and `runPandoc`
 * points pandoc at a proxy that refuses every connection in case anything gets past it.
 */
function forPandoc($: cheerio.CheerioAPI): void {
  $(
    'svg, math, iframe, frame, object, embed, video, audio, source, track, picture, link, base, script, style'
  ).remove()
  $('img').each((_i, el) => {
    if (!RASTER_DATA_URI.test($(el).attr('src') ?? '')) {
      $(el).remove()
    }
  })
  $('*').each((_i, el) => {
    if (el.type !== 'tag') {
      return
    }
    for (const name of Object.keys(el.attribs)) {
      const keep =
        name === 'id' ||
        name === 'class' ||
        name === 'alt' ||
        name === 'title' ||
        name === 'width' ||
        name === 'colspan' ||
        name === 'rowspan' ||
        name === 'data-custom-style' ||
        (name === 'src' && el.name === 'img') ||
        (name === 'href' && el.name === 'a')
      if (!keep) {
        $(el).removeAttr(name)
      }
    }
  })
}

/** What `forPandoc` lets a picture be. */
const RASTER_DATA_URI = /^data:image\/(png|jpeg|gif);base64,[A-Za-z0-9+/=]+$/

/** Whether these bytes are an SVG document, which `detectImageMime` does not look for. */
function looksLikeSvg(body: Buffer): boolean {
  const head = body.subarray(0, 1024).toString('utf8').trimStart()
  return /^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!
  )
}

/**
 * Run pandoc on `input` and collect what it writes. No shell, no files: the HTML goes in on stdin and
 * the document comes out on stdout.
 */
function runPandoc(args: string[], input: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn('pandoc', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: PANDOC_TIMEOUT,
      /*
        A proxy that refuses every connection, which pandoc honours: should a URL ever reach it past
        `forPandoc`, it gives up on that picture and carries on, rather than fetching it.
      */
      env: {
        ...process.env,
        http_proxy: DEAD_PROXY,
        https_proxy: DEAD_PROXY,
        HTTP_PROXY: DEAD_PROXY,
        HTTPS_PROXY: DEAD_PROXY,
        no_proxy: '',
        NO_PROXY: ''
      }
    })
    const chunks: Buffer[] = []
    let size = 0
    let stderr = ''
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > PANDOC_OUTPUT_LIMIT) {
        child.kill()
        return
      }
      chunks.push(chunk)
    })
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 2000) {
        stderr += chunk.toString('utf8')
      }
    })
    child.on('error', reject)
    child.on('close', (code, signal) => {
      if (code === 0 && size <= PANDOC_OUTPUT_LIMIT) {
        resolve(Buffer.concat(chunks))
      } else {
        reject(new Error(`pandoc stopped (${code ?? signal}): ${stderr.trim().slice(0, 500)}`))
      }
    })
    // -> A pandoc that exits early closes its stdin, and the write would otherwise throw
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
}

export const pageExport = new PageExport()
