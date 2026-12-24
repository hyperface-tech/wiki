import { useUserStore } from '@/stores/user'
import MarkdownIt from 'markdown-it'

/**
 * The markdown a comment may be written in, and the whole of it.
 *
 * Deliberately not the page renderer. A page is written by somebody who was granted `write:pages` and
 * goes through a pipeline of a dozen plugins, a syntax highlighter and a sanitizer; a comment is two
 * paragraphs typed into a box by whoever may `write:comments`, which on a public wiki is anybody at
 * all. So this is a second, much smaller renderer with a different question behind it -- what is the
 * least that still reads as prose.
 *
 * **`html: false` is the security boundary**, not an afterthought. With raw HTML disabled markdown-it
 * escapes every `<` it is given, so there is no markup in the output that this file did not put
 * there and there is nothing for a sanitizer to do afterwards. That is also why the source is what
 * gets stored: no HTML is ever written to the database, so nothing can be served that was sanitized
 * by an older set of rules than the ones in force today.
 *
 * What is left out is as deliberate as what is in: no headings (a comment is not a document), no
 * images (a comment box is not an upload form, and a remote image in one is a tracking pixel), no
 * tables, no footnotes, no HTML. Links are rendered but every one of them leaves with
 * `rel="nofollow ugc noopener"` and opens in a new tab.
 */

/**
 * The prose markdown this file renders, as a fresh instance whose links carry `rel`.
 *
 * Exported for the glossary's definitions (`renderers/glossary.js`), which want exactly this feature
 * set and differ only in who wrote the links -- see there. Everything said above about `html: false`
 * holds for both.
 *
 * An idea on a feedback board is rendered with it too, and STORED, so the server holds a submitted
 * render to the elements this can produce (`sanitizeProse` in the backend's
 * `helpers/sanitizeRender.ts`). Enabling a rule here that emits a new element means adding it there,
 * or it is stripped from every idea that uses it.
 *
 * @param {object} opts
 * @param {string} opts.rel What every link leaves with
 */
export function createProseMarkdown({ rel }) {
  const instance = new MarkdownIt('zero', {
    html: false,
    linkify: true,
    breaks: true,
    typographer: false
  })
    .enable([
      'blockquote',
      'code',
      'emphasis',
      'entity',
      'escape',
      'fence',
      'linkify',
      'list',
      'newline',
      'backticks',
      'link',
      'strikethrough'
    ])
    // -> Prose, and a rule across it is furniture; a heading in one would outrank the page's own
    //    headings in the outline of the view it sits in
    .disable([
      'heading',
      'lheading',
      'hr',
      'image',
      'table',
      'reference',
      'html_block',
      'html_inline'
    ])

  // -> Every link opens in a new tab: the view it is drawn in is something the reader is in the middle
  //    of, and `noopener` (which every `rel` given here carries) keeps the tab from handing back a
  //    handle to it
  instance.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    token.attrSet('rel', rel)
    token.attrSet('target', '_blank')
    return self.renderToken(tokens, idx, options)
  }
  return instance
}

/**
 * Every link a comment carries, whoever wrote it.
 *
 * `nofollow ugc` because a comment box on a public wiki is a link farm otherwise -- that is what the
 * two attributes exist to say -- and `noopener` because the tab is opened by the wiki and must not
 * hand the opened page a handle back to it.
 */
const md = createProseMarkdown({ rel: 'nofollow ugc noopener' })

/** A link to a comment, as `CommentLinkPreviews` finds one; the id is the first group. */
const COMMENT_LINK = /#comment-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

const LINE_BREAKS = new Set(['softbreak', 'hardbreak'])

/**
 * Links to comments, in three ways.
 *
 * Every one is marked (`comment-link`, with the comment's id), which is what the hover preview
 * (`CommentLinkHover.vue`) looks for. Where a card under the message shows it (`env.cardLinks`), a
 * pasted link on a line of its own is left out: the card says who wrote what, and the address above it
 * says nothing. A pasted link inside a sentence is kept but drawn as `env.linkLabel` rather than the
 * whole address. A link given text of its own is left as written, as is one to the message itself,
 * which gets no card.
 */
md.core.ruler.push('comment_links', (state) => {
  for (const token of state.tokens) {
    for (const kid of token.type === 'inline' ? (token.children ?? []) : []) {
      const id = kid.type === 'link_open' ? kid.attrGet('href')?.match(COMMENT_LINK)?.[1] : null
      if (id) {
        kid.attrJoin('class', 'comment-link')
        kid.attrSet('data-comment-id', id.toLowerCase())
      }
    }
  }
  if (!state.env?.cardLinks) {
    return
  }
  for (const [index, token] of state.tokens.entries()) {
    if (token.type !== 'inline' || !token.children) {
      continue
    }
    const kids = token.children
    const isRawCommentLink = (at) => {
      const href = kids[at]?.type === 'link_open' ? kids[at].attrGet('href') : null
      const id = href?.match(COMMENT_LINK)?.[1]
      return (
        Boolean(id) &&
        id !== state.env.selfId &&
        kids[at + 1]?.type === 'text' &&
        kids[at + 1].content === href &&
        kids[at + 2]?.type === 'link_close'
      )
    }
    const kept = []
    for (let at = 0; at < kids.length; at++) {
      const before = kept.at(-1)
      const after = kids[at + 3]
      if (
        isRawCommentLink(at) &&
        (!before || LINE_BREAKS.has(before.type)) &&
        (!after || LINE_BREAKS.has(after.type))
      ) {
        // -> The line goes with it: the break before, or else the one after
        if (before) {
          kept.pop()
        } else if (after) {
          at++
        }
        at += 2
        continue
      }
      if (isRawCommentLink(at) && state.env.linkLabel) {
        kids[at + 1].content = state.env.linkLabel
        kids[at].attrJoin('class', 'is-short')
      }
      kept.push(kids[at])
    }
    token.children = kept
    // -> A paragraph that was nothing but such links is not drawn at all
    if (kept.length < 1 && state.tokens[index - 1]?.type === 'paragraph_open') {
      state.tokens[index - 1].hidden = true
      state.tokens[index + 1].hidden = true
    }
  }
})

/**
 * A mention as it is written in a comment: `@handle`.
 *
 * The same pattern the server matches with (`models/comments.ts`), including the lookbehind that
 * keeps an email address and a path from being read as one -- `a@b.com` and `docs/@handle` mention
 * nobody.
 */
const MENTION_PATTERN = /(?<![\w@/])@([A-Za-z0-9_-]{3,32})/g

/** What a character becomes in the HTML this file writes around the markdown it rendered. */
const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

function htmlEscape(value) {
  return `${value}`.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char])
}

/**
 * Turn the mentions in rendered HTML into links to the people they name.
 *
 * Run over the OUTPUT rather than the source, and only over its text: `@handle` inside a code span or
 * a fenced block is a piece of code somebody is quoting, not somebody being addressed, and rewriting
 * it would corrupt what they were quoting. So the scan skips anything between `<` and `>` (an
 * attribute could hold an `@`, in a `mailto:` link most obviously) and anything inside a `<code>`.
 *
 * A handle nobody holds is left as the text that was typed. A mention that linked to whoever happened
 * to take the handle later would be worse than no link at all.
 *
 * @param {string} html Rendered markdown
 * @param {Map<string, {id: string, name: string, handle: string}>} targets Handles, folded to lower
 *   case, that resolved to somebody
 */
function linkMentions(html, targets) {
  if (targets.size < 1) {
    return html
  }
  let out = ''
  let index = 0
  // -> One pass, splitting on the two things that must not be rewritten: tags, and code elements
  //    with everything between them
  const skip = /<code[\s>][\s\S]*?<\/code>|<[^>]*>/gi
  let match
  while ((match = skip.exec(html)) !== null) {
    out += replaceMentions(html.slice(index, match.index), targets)
    out += match[0]
    index = match.index + match[0].length
  }
  return out + replaceMentions(html.slice(index), targets)
}

function replaceMentions(text, targets) {
  return text.replace(MENTION_PATTERN, (written, handle) => {
    const target = targets.get(handle.toLowerCase())
    if (!target) {
      return written
    }
    const mine = useUserStore().id === target.id ? ' is-me' : ''
    return `<a class="comment-mention${mine}" href="/_user/${target.id}" title="${htmlEscape(target.name)}">@${htmlEscape(target.handle)}</a>`
  })
}

/**
 * Render one comment.
 *
 * @param {string} source Markdown as it was typed
 * @param {Array<{id: string, name: string, handle: string}>} mentions Handles that resolved to
 *   somebody, as the comments endpoint answered with them for this page. Absent, mentions are drawn
 *   as the plain text they were written as -- which is what the composer's preview does, since it has
 *   not asked the server about anything yet.
 * @param {object} [options]
 * @param {boolean} [options.cardLinks] Whether `CommentLinkPreviews` draws a card under this message,
 *   which a pasted link to a comment is then left to
 * @param {string} [options.selfId] The message's own id, whose link gets no card and so stays
 * @param {string} [options.linkLabel] What a pasted comment link inside a sentence is drawn as
 * @returns {string} HTML, safe to hand to `v-html`: nothing in it came from the source unescaped
 */
export function renderComment(
  source,
  mentions = [],
  { cardLinks = false, selfId = '', linkLabel = '' } = {}
) {
  const targets = new Map(mentions.map((m) => [m.handle.toLowerCase(), m]))
  return linkMentions(md.render(source ?? '', { cardLinks, selfId, linkLabel }), targets)
}

export default renderComment
