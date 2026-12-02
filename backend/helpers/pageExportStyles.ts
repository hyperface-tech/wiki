/**
 * The stylesheet an exported page is printed with.
 *
 * Its own rather than the reading view's: the page is printed on its own, with none of the app around
 * it, so the content styles that hang off `.page-contents` and the theme's custom properties are not
 * there to inherit from. What it reproduces is the look of the content on paper — the same fonts, the
 * same admonition colours — not the reading view's layout. Light only, whatever the reader's theme:
 * paper is white, and code reads better in a light scheme on it.
 *
 * The fonts are the app's own, under `/_assets/fonts`, which the export answers from the disk the same
 * way the app serves them.
 */
export const EXPORT_CSS = `
@font-face { font-family: 'Roboto'; font-weight: 400; src: url(/_assets/fonts/roboto/roboto-all-regular.woff2) format('woff2'); }
@font-face { font-family: 'Roboto'; font-weight: 500; src: url(/_assets/fonts/roboto/roboto-all-500.woff2) format('woff2'); }
@font-face { font-family: 'Roboto'; font-weight: 700; src: url(/_assets/fonts/roboto/roboto-all-700.woff2) format('woff2'); }
@font-face { font-family: 'Roboto Mono'; src: url(/_assets/fonts/roboto-mono/roboto-mono.woff2) format('woff2'); }

@page { size: A4; margin: 18mm 16mm; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body {
  margin: 0;
  font-family: Roboto, 'Liberation Sans', Arial, sans-serif;
  font-size: 10.5pt;
  line-height: 1.55;
  color: #1f2328;
  background: #fff;
}
main.export { max-width: 100%; }
.export-title {
  font-size: 22pt;
  font-weight: 500;
  margin: 0 0 14pt;
  padding-bottom: 8pt;
  border-bottom: 2px solid #e0e0e0;
}
h1, h2, h3, h4, h5, h6 { font-weight: 500; line-height: 1.25; margin: 1.4em 0 0.5em; break-after: avoid; }
h1 { font-size: 18pt; }
h2 { font-size: 15pt; padding-bottom: 3pt; border-bottom: 1px solid #eaecef; }
h3 { font-size: 12.5pt; }
h4 { font-size: 11pt; }
h5, h6 { font-size: 10.5pt; color: #57606a; }
p, ul, ol, dl, table, pre, blockquote, details { margin: 0 0 0.8em; }
ul, ol { padding-left: 1.6em; }
li + li { margin-top: 0.2em; }
a { color: #1565c0; text-decoration: none; }
hr { border: 0; border-top: 1px solid #e0e0e0; margin: 1.4em 0; }
img { max-width: 100%; height: auto; break-inside: avoid; }
sub, sup { font-size: 75%; }

table { border-collapse: collapse; width: 100%; font-size: 9.5pt; }
tr { break-inside: avoid; }
th, td { border: 1px solid #d0d7de; padding: 5pt 7pt; vertical-align: top; text-align: start; }
th { background: #f6f8fa; font-weight: 500; }
th p:last-child, td p:last-child { margin-bottom: 0; }
thead { display: table-header-group; }

code {
  font-family: 'Roboto Mono', 'Liberation Mono', monospace;
  font-size: 0.88em;
  background: #f3f4f6;
  border-radius: 3px;
  padding: 0.1em 0.3em;
}
pre {
  background: #f6f8fa;
  border: 1px solid #e5e7eb;
  border-radius: 4px;
  padding: 8pt 10pt;
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 8.8pt;
  line-height: 1.45;
}
pre code { background: none; padding: 0; font-size: inherit; }

blockquote { margin-inline-start: 0; padding: 2pt 12pt; border-inline-start: 3px solid #d0d7de; color: #57606a; }
blockquote > :last-child { margin-bottom: 0; }
blockquote.is-info, blockquote:has(> .is-info),
blockquote.is-success, blockquote:has(> .is-success),
blockquote.is-important, blockquote:has(> .is-important),
blockquote.is-warning, blockquote:has(> .is-warning),
blockquote.is-danger, blockquote:has(> .is-danger) {
  padding: 8pt 12pt;
  border-inline-start-width: 4px;
  border-radius: 0 4px 4px 0;
  color: #1f2328;
  break-inside: avoid;
}
blockquote.is-info, blockquote:has(> .is-info) { border-color: #1976d2; background: #e3f2fd; }
blockquote.is-success, blockquote:has(> .is-success) { border-color: #2e7d32; background: #e8f5e9; }
blockquote.is-important, blockquote:has(> .is-important) { border-color: #6a1b9a; background: #f3e5f5; }
blockquote.is-warning, blockquote:has(> .is-warning) { border-color: #ef6c00; background: #fff3e0; }
blockquote.is-danger, blockquote:has(> .is-danger) { border-color: #c62828; background: #ffebee; }
blockquote .alert-title { font-weight: 600; margin-bottom: 0.3em; }

details > summary { font-weight: 500; list-style: none; }
details > summary::-webkit-details-marker { display: none; }
.export-diagram { margin: 0 0 0.8em; break-inside: avoid; }
.export-diagram.is-center { text-align: center; }
.export-diagram svg { max-width: 100%; height: auto; }
.export-diagram-caption { color: #57606a; font-size: 9pt; margin-top: 4pt; }
.export-missing { color: #57606a; }
.contains-task-list { list-style: none; padding-inline-start: 0.4em; }

/* highlight.js, light */
.hljs-comment, .hljs-quote { color: #6a737d; font-style: italic; }
.hljs-keyword, .hljs-selector-tag, .hljs-type, .hljs-meta .hljs-keyword { color: #d73a49; }
.hljs-string, .hljs-regexp, .hljs-addition, .hljs-attr .hljs-string { color: #032f62; }
.hljs-number, .hljs-literal, .hljs-variable, .hljs-template-variable, .hljs-attr, .hljs-attribute { color: #005cc5; }
.hljs-title, .hljs-section, .hljs-function .hljs-title, .hljs-title.function_ { color: #6f42c1; }
.hljs-name, .hljs-built_in, .hljs-symbol, .hljs-bullet { color: #22863a; }
.hljs-deletion { color: #b31d28; background: #ffeef0; }
.hljs-emphasis { font-style: italic; }
.hljs-strong { font-weight: bold; }
`
