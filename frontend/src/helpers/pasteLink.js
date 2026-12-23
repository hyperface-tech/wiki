/**
 * Pasting an address over selected text links the text to it, as Confluence and Docmost do: in the
 * comment box, the visual editor and the source editors alike. These are the pieces they share.
 */

/** A pasted address worth linking to: one http(s) or mailto address and nothing else. */
const LINKABLE = /^(https?:\/\/|mailto:)\S+$/i

/** The address on the clipboard, or null when what is pasted is not just one. */
export function pastedUrl(clipboardData) {
  const text = clipboardData?.getData('text/plain')?.trim() ?? ''
  return LINKABLE.test(text) ? text : null
}

/**
 * In a Monaco source editor: replace a one-line selection with a link to the pasted address, written
 * by `write(text, url)` in the editor's own syntax. Answers whether it did, having taken the paste over
 * if so -- the listener runs in capture above Monaco, so `stopPropagation` keeps Monaco from pasting
 * the address over the selection as well.
 */
export function pasteLinkInMonaco(editor, event, write) {
  const url = pastedUrl(event.clipboardData)
  const selection = editor?.getSelection()
  if (!url || !selection || selection.isEmpty()) {
    return false
  }
  const text = editor.getModel().getValueInRange(selection)
  if (text.includes('\n')) {
    return false
  }
  event.preventDefault()
  event.stopPropagation()
  editor.executeEdits('paste-link', [
    { range: selection, text: write(text, url), forceMoveMarkers: true }
  ])
  editor.pushUndoStop()
  return true
}

/** A markdown link: brackets in the text escaped, and an address with spaces or parentheses fenced. */
export function markdownLink(text, url) {
  const href = /[\s()]/.test(url) ? `<${url}>` : url
  return `[${text.replace(/([[\]])/g, '\\$1')}](${href})`
}

/** An AsciiDoc link: the address, then the text in brackets with a closing bracket escaped. */
export function asciidocLink(text, url) {
  return `${url}[${text.replace(/]/g, '\\]')}]`
}
