---
paths:
  - "backend/models/pageExport.ts"
  - "backend/helpers/pageExportStyles.ts"
  - "blocks/block-diagram/component.js"
---

# Page export (PDF / Word)

The **Export** menu in the page header (`PageHeader.vue`, next to Print, behind the theme's
`showExportBtn`) downloads the page as a PDF or a `.docx`: its title and content, none of the wiki
around it. `GET /_api/sites/:siteId/pages/:pageId/export?format=pdf|docx` in `api/pages.ts` answers it;
`models/pageExport.ts` makes the file.

- **Made from the stored render**, not the source: the one form every editor produces, already
  sanitized against its author. It is loaded into the Puppeteer extension's headless shell with
  **JavaScript off** and request interception on; every request is answered by the model — the page
  from memory, `/_files/…` through the route's `readFileForExport` (`mayReadAsset`, the question
  `/_files` asks), `/_assets/fonts/…` from the disk, other images through `fetchPublic`, anything
  else aborted. So **the reader's access decides the content**, a picture included, and nothing the
  page points at reaches this machine's network.
- **Diagrams are drawn by `block-diagram` itself**, in a separate page holding only the compiled
  block (from `blocks/compiled`, built-in only), the fonts and the sources as text. The model creates
  `<block-diagram theme="default"><pre>…</pre></block-diagram>` and reads the `svg` (or `.error`) out of
  its shadow root — so **a change to how that block takes its source or where it puts its drawing
  breaks export**. A bare mermaid fence outside a block is drawn too; one that cannot be drawn goes
  back in as code. Every other block comes out as stored, as it does for a reader with JavaScript off.
- **Word is pandoc**, HTML on stdin, document on stdout, no files. **pandoc fetches whatever an
  `img` (or an `iframe`, …) names** — a path off this server's disk, a URL from this server's network —
  so every picture is inlined as a `data:` URI first (raster ones as fetched; SVG, WebP and diagrams
  as a PNG screenshot of the element) and `forPandoc` then allow-lists what is left: `img` with an
  inline PNG/JPEG/GIF only, no other element or attribute that names a file or a URL. pandoc also runs
  behind a proxy that refuses every connection. `--sandbox` would be simpler but cannot be used: the
  Debian pandoc the image installs (3.1) fails every `.docx` in it ("Could not find data file
  data/data/docx/[Content_Types].xml"). Keep both guards if that changes.
- The title goes into the Word body as a `data-custom-style="Title"` div (Word's Title style); pandoc
  only puts `<title>` in the file properties.
- **No CJK or emoji font ships in the image** (`fonts-liberation` only), so such text prints as boxes
  in a PDF. A Word file is unaffected — Word draws it with the reader's fonts.
- **Limits are per instance**: two exports at once, eight waiting, then 503 (`exportBusy`); 90 s per
  export, after which its browser context is closed (504); `limitExports` per user on the route. One
  browser is shared by the exports and closed after a minute idle — it is a separate process from the
  render queue's.
- **Missing extensions are a 503 before anything is queued** (`ensureCanExport`): Puppeteer for
  either format, pandoc for Word. The official image ships both.
- A `<details>` whose summary reads `💬 Comments (n)` is left out: it is a page's discussion copied
  into its body by a comment sync, not content.
