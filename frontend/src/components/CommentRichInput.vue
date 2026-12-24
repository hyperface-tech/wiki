<template>
  <div class="comment-rich-input" :class="{ 'is-focused': state.focused, 'is-disabled': disable }">
    <div class="comment-rich-toolbar" role="toolbar" :aria-label="t('common.comments.formatting')">
      <template v-for="(tool, idx) of TOOLS" :key="tool.key">
        <span v-if="tool.key === '|'" class="comment-rich-sep" />
        <button
          v-else
          type="button"
          class="comment-rich-tool"
          :class="{ 'is-active': state.active[tool.key] }"
          :aria-label="t(`common.comments.format.${tool.key}`)"
          :aria-pressed="Boolean(state.active[tool.key])"
          :disabled="disable || state.preview"
          :data-idx="idx"
          @mousedown.prevent="run(tool)">
          <w-icon :name="tool.icon" size="16px" />
          <w-tooltip
            >{{ t(`common.comments.format.${tool.key}`)
            }}{{ tool.hint ? ` (${keyHint(tool.hint)})` : '' }}</w-tooltip
          >
        </button>
      </template>
      <span class="flex-1" />
      <button
        type="button"
        class="comment-rich-tool comment-rich-preview-btn"
        :class="{ 'is-active': state.preview }"
        :aria-label="t('common.comments.preview')"
        :aria-pressed="state.preview"
        @mousedown.prevent="togglePreview">
        <w-icon name="tabler:eye" size="16px" />
        <span class="comment-rich-preview-label">{{ t('common.comments.preview') }}</span>
        <w-tooltip>{{ t('common.comments.preview') }}</w-tooltip>
      </button>
    </div>
    <!-- -> The link being written or changed, under the toolbar rather than in a browser prompt -->
    <form
      v-if="state.linkbar"
      class="comment-rich-linkbar"
      @submit.prevent="applyLink"
      @keydown.esc.prevent.stop="closeLinkbar">
      <w-icon name="tabler:link" size="14px" class="comment-rich-linkbar-icon" />
      <input
        ref="linkUrlEl"
        v-model="state.linkbar.href"
        class="comment-rich-linkbar-input"
        type="text"
        inputmode="url"
        :aria-label="t('common.comments.format.linkPrompt')"
        :placeholder="t('common.comments.format.linkPrompt')" />
      <input
        v-if="state.linkbar.needsText"
        v-model="state.linkbar.text"
        class="comment-rich-linkbar-input"
        type="text"
        :aria-label="t('common.comments.format.linkText')"
        :placeholder="t('common.comments.format.linkText')" />
      <span class="comment-rich-linkbar-actions">
        <button type="submit" class="comment-rich-linkbar-btn is-primary">
          {{ t('common.actions.apply') }}
        </button>
        <button
          v-if="state.linkbar.editing"
          type="button"
          class="comment-rich-linkbar-btn"
          @click="removeLink">
          {{ t('common.comments.format.linkRemove') }}
        </button>
        <button
          type="button"
          class="comment-rich-tool"
          :aria-label="t('common.actions.cancel')"
          @click="closeLinkbar">
          <w-icon name="tabler:x" size="14px" />
        </button>
      </span>
    </form>
    <div
      v-show="!state.preview"
      ref="mountEl"
      class="comment-rich-surface"
      :style="{ minHeight: surfaceHeight }" />
    <div
      v-if="state.preview"
      class="comment-rich-preview page-comment-body"
      :style="{ minHeight: surfaceHeight }">
      <div v-if="modelValue.trim().length > 0" v-html="renderComment(modelValue)" />
      <div v-else class="text-grey-6">{{ t('common.comments.previewEmpty') }}</div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import MarkdownIt from 'markdown-it'

import { pastedUrl } from '@/helpers/pasteLink'
import { renderComment } from '@/renderers/comment'
import { Schema } from 'prosemirror-model'
import { EditorState, Plugin, Selection, TextSelection } from 'prosemirror-state'
import { Decoration, DecorationSet, EditorView } from 'prosemirror-view'
import { history, redo, undo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import {
  baseKeymap,
  chainCommands,
  exitCode,
  joinTextblockBackward,
  lift,
  setBlockType,
  toggleMark,
  wrapIn
} from 'prosemirror-commands'
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list'
import {
  InputRule,
  inputRules,
  textblockTypeInputRule,
  wrappingInputRule
} from 'prosemirror-inputrules'
import {
  MarkdownParser,
  MarkdownSerializer,
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  schema as markdownSchema
} from 'prosemirror-markdown'

/**
 * A comment box that formats as it is typed, as Confluence's does, and still reads and writes the
 * same markdown the comments are stored and rendered as (`renderers/comment.js`). Only what that
 * renderer draws is in the schema: no headings, rules or images.
 */
const props = defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  disable: { type: Boolean, default: false },
  rows: { type: [String, Number], default: 4 },
  /** Gets every keydown first; returning true means it was handled (the mention menu). */
  onKey: { type: Function, default: null }
})

const emit = defineEmits(['update:modelValue', 'change'])

const { t } = useI18n()

const schema = new Schema({
  nodes: markdownSchema.spec.nodes.remove('heading').remove('horizontal_rule').remove('image'),
  marks: markdownSchema.spec.marks.addToEnd('strike', {
    parseDOM: [{ tag: 's' }, { tag: 'del' }, { tag: 'strike' }],
    toDOM: () => ['s', 0]
  })
})

const { heading: _h, hr: _hr, image: _img, ...parserTokens } = defaultMarkdownParser.tokens
const parser = new MarkdownParser(
  schema,
  new MarkdownIt('commonmark', { html: false, breaks: true })
    .disable(['heading', 'lheading', 'hr', 'image', 'html_block', 'html_inline'])
    .enable('strikethrough'),
  { ...parserTokens, s: { mark: 'strike' } }
)

const serializer = new MarkdownSerializer(defaultMarkdownSerializer.nodes, {
  ...defaultMarkdownSerializer.marks,
  strike: { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true }
})

const { strong, em, code, strike, link } = schema.marks
const {
  code_block: codeBlock,
  bullet_list: bulletList,
  ordered_list: orderedList,
  blockquote,
  paragraph
} = schema.nodes

/** The whole link the caret or selection starts in, with its address, or null outside one. */
function linkRangeAt(editorState) {
  const { $from } = editorState.selection
  const mark =
    link.isInSet($from.marks()) ??
    link.isInSet($from.nodeAfter?.marks ?? []) ??
    link.isInSet($from.nodeBefore?.marks ?? [])
  if (!mark) {
    return null
  }
  const base = $from.start()
  const spans = []
  $from.parent.forEach((node, offset) => {
    spans.push({
      from: base + offset,
      to: base + offset + node.nodeSize,
      has: Boolean(mark.isInSet(node.marks))
    })
  })
  const at = spans.findIndex((span) => span.has && $from.pos >= span.from && $from.pos <= span.to)
  if (at < 0) {
    return null
  }
  let first = at
  let last = at
  while (first > 0 && spans[first - 1].has) {
    first--
  }
  while (last < spans.length - 1 && spans[last + 1].has) {
    last++
  }
  return { from: spans[first].from, to: spans[last].to, href: mark.attrs.href }
}

/**
 * Open the link bar: on a link, to change or remove it; on a selection, to make it one; on nothing,
 * to write a new one with its text.
 */
function toggleLink(editorState, dispatch) {
  if (!dispatch) {
    return true
  }
  const { from, to, empty } = editorState.selection
  const existing = linkRangeAt(editorState)
  state.linkbar = existing
    ? { ...existing, text: '', needsText: false, editing: true }
    : { from, to, href: '', text: '', needsText: empty, editing: false }
  nextTick(() => linkUrlEl.value?.focus())
  return true
}

function closeLinkbar() {
  state.linkbar = null
  view?.focus()
}

function applyLink() {
  const bar = state.linkbar
  let href = bar.href.trim()
  if (!href) {
    return bar.editing ? removeLink() : closeLinkbar()
  }
  // -> A bare `example.com` is a web address; a scheme, a path or an anchor is kept as written
  if (!/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(href)) {
    href = `https://${href}`
  }
  const { tr } = view.state
  let { from, to } = bar
  if (bar.needsText) {
    const text = bar.text.trim() || href
    tr.insertText(text, from)
    to = from + text.length
  }
  tr.removeMark(from, to, link).addMark(from, to, link.create({ href }))
  tr.setSelection(TextSelection.create(tr.doc, to)).removeStoredMark(link)
  view.dispatch(tr)
  closeLinkbar()
}

/** An address pasted over selected text links the text to it, as Confluence and Docmost do. */
function linkOnPaste(ev) {
  const { from, to, empty } = view.state.selection
  const text = pastedUrl(ev.clipboardData)
  if (empty || !text) {
    return false
  }
  view.dispatch(
    view.state.tr.removeMark(from, to, link).addMark(from, to, link.create({ href: text }))
  )
  return true
}

function removeLink() {
  const { from, to } = state.linkbar
  view.dispatch(view.state.tr.removeMark(from, to, link))
  closeLinkbar()
}

function toggleBlock(type) {
  return (state, dispatch) =>
    state.selection.$from.parent.type === type
      ? setBlockType(paragraph)(state, dispatch)
      : setBlockType(type)(state, dispatch)
}

const TOOLS = [
  { key: 'bold', icon: 'tabler:bold', hint: '⌘B', mark: strong, cmd: toggleMark(strong) },
  { key: 'italic', icon: 'tabler:italic', hint: '⌘I', mark: em, cmd: toggleMark(em) },
  {
    key: 'strike',
    icon: 'tabler:strikethrough',
    hint: '⌘⇧X',
    mark: strike,
    cmd: toggleMark(strike)
  },
  { key: 'code', icon: 'tabler:code', hint: '⌘E / ⌘⇧M', mark: code, cmd: toggleMark(code) },
  { key: 'link', icon: 'tabler:link', hint: '⌘K', mark: link, cmd: toggleLink },
  { key: '|' },
  {
    key: 'bulletList',
    icon: 'tabler:list',
    hint: '⌘⇧8',
    cmd: wrapInList(bulletList),
    node: bulletList
  },
  {
    key: 'orderedList',
    hint: '⌘⇧7',
    icon: 'tabler:list-numbers',
    cmd: wrapInList(orderedList),
    node: orderedList
  },
  { key: 'quote', icon: 'tabler:quote', hint: '⌘⇧9', cmd: wrapIn(blockquote), node: blockquote },
  {
    key: 'codeBlock',
    icon: 'tabler:source-code',
    hint: '⌘⌥C or ```',
    cmd: toggleBlock(codeBlock),
    node: codeBlock
  }
]

/**
 * Backspace at the very start of a code block, or of the FIRST line of a list or quote, turns it back
 * into plain text, as the page editor does. Any later line is joined onto the end of the line above
 * (`joinTextblockBackward`), as in any word processor.
 */
function unwrapAtStart(state, dispatch) {
  const { $cursor } = state.selection
  if (!$cursor || $cursor.parentOffset > 0) {
    return false
  }
  if ($cursor.parent.type === codeBlock) {
    return setBlockType(paragraph)(state, dispatch)
  }
  // -> The textblock's own index in its wrapper, and the wrapper's in ITS parent, at each depth up
  const firstAt = (depth) => $cursor.index(depth) === 0
  const d = $cursor.depth
  if (d >= 2 && $cursor.node(d - 1).type === schema.nodes.list_item) {
    return firstAt(d - 1) && firstAt(d - 2) && liftListItem(schema.nodes.list_item)(state, dispatch)
  }
  if (d >= 1 && $cursor.node(d - 1).type === blockquote) {
    return firstAt(d - 1) && lift(state, dispatch)
  }
  return false
}

/**
 * Right arrow at the end of inline code steps out of it, as in Confluence: what is typed next is plain
 * text. Needed where the code ends the line, since there the caret has nowhere further to go.
 */
function exitInlineCode(state, dispatch) {
  const { $cursor } = state.selection
  if (!$cursor) {
    return false
  }
  const inCode = code.isInSet(state.storedMarks ?? $cursor.marks())
  const codeAfter = $cursor.nodeAfter && code.isInSet($cursor.nodeAfter.marks)
  if (!inCode || codeAfter) {
    return false
  }
  dispatch?.(state.tr.removeStoredMark(code))
  return true
}

/** Enter on an empty last line of a code block leaves it, for a paragraph under it. */
function exitCodeOnEmptyLine(state, dispatch) {
  const { $cursor } = state.selection
  if (!$cursor || $cursor.parent.type !== codeBlock) {
    return false
  }
  const text = $cursor.parent.textContent
  if (!text.endsWith('\n') || $cursor.parentOffset !== text.length) {
    return false
  }
  if (dispatch) {
    const tr = state.tr.delete($cursor.pos - 1, $cursor.pos)
    const after = tr.mapping.map($cursor.after())
    tr.insert(after, paragraph.create())
    tr.setSelection(Selection.near(tr.doc.resolve(after + 1)))
    dispatch(tr.scrollIntoView())
  }
  return true
}

const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform)

/** The shortcut as this keyboard writes it: ⌘⇧⌥ on a Mac, Ctrl+Shift+Alt+ elsewhere. */
function keyHint(hint) {
  return IS_MAC ? hint : hint.replace(/⌘/g, 'Ctrl+').replace(/⇧/g, 'Shift+').replace(/⌥/g, 'Alt+')
}

function isMarkActive(state, type) {
  const { from, $from, to, empty } = state.selection
  return empty
    ? Boolean(type.isInSet(state.storedMarks || $from.marks()))
    : state.doc.rangeHasMark(from, to, type)
}

function isNodeActive(state, type) {
  const { $from } = state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type === type) {
      return true
    }
  }
  return false
}

function markInputRule(regexp, type) {
  return new InputRule(regexp, (state, match, start, end) => {
    const inner = match[2]
    const lead = match[1].length
    return state.tr
      .delete(start + lead, end)
      .insertText(inner, start + lead)
      .addMark(start + lead, start + lead + inner.length, type.create())
      .removeStoredMark(type)
  })
}

const rules = inputRules({
  rules: [
    markInputRule(/(^|[^`])`([^`]+)`$/, code),
    markInputRule(/(^|[^*])\*\*([^*]+)\*\*$/, strong),
    markInputRule(/(^|[^~])~~([^~]+)~~$/, strike),
    markInputRule(/(^|[^*\w])\*([^*]+)\*$/, em),
    markInputRule(/(^|[^_\w])_([^_]+)_$/, em),
    textblockTypeInputRule(/^```$/, codeBlock),
    wrappingInputRule(/^\s*>\s$/, blockquote),
    wrappingInputRule(/^\s*([-+*])\s$/, bulletList),
    wrappingInputRule(/^(\d+)\.\s$/, orderedList, (match) => ({ order: Number(match[1]) }))
  ]
})

const placeholderPlugin = new Plugin({
  props: {
    // -> On the empty block itself, so it sits inside that block's padding (a code block's included)
    decorations: (state) => {
      const first = state.doc.firstChild
      const empty = state.doc.childCount === 1 && first.isTextblock && first.content.size === 0
      return empty
        ? DecorationSet.create(state.doc, [
            Decoration.node(0, first.nodeSize, {
              class: 'is-placeholder',
              'data-placeholder': props.placeholder
            })
          ])
        : null
    }
  }
})

// -> An `@handle` is drawn as a chip while it is being typed, as it will be once posted; not in code
const mentionPlugin = new Plugin({
  props: {
    decorations: (state) => {
      const marks = []
      state.doc.descendants((node, pos, parent) => {
        if (
          !node.isText ||
          parent.type.spec.code ||
          node.marks.some((mark) => mark.type === code)
        ) {
          return
        }
        for (const match of node.text.matchAll(/(?<![\w@/])@[A-Za-z0-9_-]{1,32}/g)) {
          const from = pos + match.index
          marks.push(Decoration.inline(from, from + match[0].length, { class: 'comment-mention' }))
        }
      })
      return marks.length > 0 ? DecorationSet.create(state.doc, marks) : null
    }
  }
})

const mountEl = ref(null)
const linkUrlEl = ref(null)
const state = reactive({
  focused: false,
  active: {},
  preview: false,
  /** The link bar while it is open: the range it applies to, and what has been typed into it. */
  linkbar: null
})

// -> Roomier than a textarea's rows: a line of 13.5px text is ~21px, and the box starts a few taller
const surfaceHeight = computed(() => `${Math.max(Number(props.rows), 3) * 24 + 40}px`)

/** The comment as it will be drawn once posted -- mentions as typed, since none is resolved yet. */
function togglePreview() {
  state.preview = !state.preview
  if (!state.preview) {
    view?.focus()
  }
}
let view = null
let lastEmitted = props.modelValue

function parse(markdown) {
  return parser.parse(markdown || '') ?? schema.node('doc', null, [schema.node('paragraph')])
}

function refreshActive(editorState) {
  const active = {}
  for (const tool of TOOLS) {
    if (tool.mark) {
      active[tool.key] = isMarkActive(editorState, tool.mark)
    } else if (tool.node) {
      active[tool.key] = isNodeActive(editorState, tool.node)
    }
  }
  state.active = active
}

function run(tool) {
  if (!view || props.disable) {
    return
  }
  tool.cmd(view.state, view.dispatch)
  view.focus()
}

function createState(markdown) {
  return EditorState.create({
    doc: parse(markdown),
    plugins: [
      rules,
      keymap({
        'Mod-z': undo,
        'Shift-Mod-z': redo,
        'Mod-y': redo,
        'Mod-b': toggleMark(strong),
        'Mod-i': toggleMark(em),
        'Mod-e': toggleMark(code),
        'Shift-Mod-m': toggleMark(code),
        'Shift-Mod-8': wrapInList(bulletList),
        'Shift-Mod-7': wrapInList(orderedList),
        'Shift-Mod-9': wrapIn(blockquote),
        'Mod-Alt-c': toggleBlock(codeBlock),
        'Shift-Mod-x': toggleMark(strike),
        'Mod-k': toggleLink,
        'Shift-Enter': chainCommands(exitCode, (st, dispatch) => {
          dispatch?.(st.tr.replaceSelectionWith(schema.nodes.hard_break.create()).scrollIntoView())
          return true
        }),
        Enter: chainCommands(exitCodeOnEmptyLine, splitListItem(schema.nodes.list_item)),
        Backspace: chainCommands(unwrapAtStart, joinTextblockBackward),
        ArrowRight: exitInlineCode,
        Tab: sinkListItem(schema.nodes.list_item),
        'Shift-Tab': liftListItem(schema.nodes.list_item)
      }),
      keymap(baseKeymap),
      history(),
      placeholderPlugin,
      mentionPlugin
    ]
  })
}

onMounted(() => {
  view = new EditorView(mountEl.value, {
    state: createState(props.modelValue),
    editable: () => !props.disable,
    attributes: { 'aria-label': props.placeholder, 'aria-multiline': 'true', role: 'textbox' },
    handleKeyDown: (_view, ev) => Boolean(props.onKey?.(ev)),
    handlePaste: (_view, ev) => linkOnPaste(ev),
    handleDOMEvents: {
      focus: () => {
        state.focused = true
        return false
      },
      blur: () => {
        state.focused = false
        return false
      }
    },
    dispatchTransaction(tr) {
      view.updateState(view.state.apply(tr))
      refreshActive(view.state)
      if (tr.docChanged) {
        lastEmitted = serializer.serialize(view.state.doc)
        emit('update:modelValue', lastEmitted)
      }
      emit('change')
    }
  })
  refreshActive(view.state)
})

onBeforeUnmount(() => {
  view?.destroy()
  view = null
})

// -> Set from outside (cleared after posting, a quote put in for a reply): rebuilt, history and all
watch(
  () => props.modelValue,
  (value) => {
    if (view && value !== lastEmitted) {
      lastEmitted = value
      view.updateState(createState(value))
      refreshActive(view.state)
    }
  }
)

watch(
  () => props.disable,
  () => view?.setProps({})
)

defineExpose({
  focus(options) {
    state.preview = false
    if (!view) {
      return
    }
    view.focus(options)
    const { tr, doc } = view.state
    // -> Ending in a quote (a reply's), the caret goes on a fresh line under it, not into it
    if (doc.lastChild.type !== paragraph) {
      tr.insert(doc.content.size, paragraph.create())
    }
    view.dispatch(tr.setSelection(Selection.atEnd(tr.doc)))
  },
  /** The `@word` right before the caret, and where it starts, or null. */
  mentionUnderCaret() {
    if (!view) {
      return null
    }
    const { $from, empty } = view.state.selection
    if (!empty || $from.parent.type.spec.code || isMarkActive(view.state, code)) {
      return null
    }
    const before = $from.parent.textBetween(0, $from.parentOffset, null, '￼')
    const match = /(?:^|[^\w@/])@([A-Za-z0-9_-]{0,32})$/.exec(before)
    return match ? { query: match[1], start: $from.pos - match[1].length - 1 } : null
  },
  /** Where the caret is on screen, for a popup to sit beside it, or null. */
  caretRect() {
    if (!view) {
      return null
    }
    const { left, top, bottom } = view.coordsAtPos(view.state.selection.from)
    return { left, top, bottom }
  },
  /** Puts text in place of everything from `start` to the caret. */
  replaceToCaret(start, text) {
    if (!view) {
      return
    }
    view.dispatch(view.state.tr.insertText(text, start, view.state.selection.from))
    view.focus()
  }
})
</script>

<style lang="scss">
.comment-rich-input {
  container-type: inline-size;
  border: 1px solid #dee2e6;
  border-radius: 6px;
  background-color: #fff;
  transition:
    border-color 0.12s,
    box-shadow 0.12s;

  &.is-focused {
    border-color: $primary;
    box-shadow: 0 0 0 1px $primary;
  }

  &.is-disabled {
    opacity: 0.6;
  }

  @at-root .body--dark & {
    border-color: rgba(255, 255, 255, 0.16);
    background-color: rgba(255, 255, 255, 0.03);
  }
}

.comment-rich-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1px;
  padding: 3px 4px;
  border-bottom: 1px solid #f1f3f5;

  @at-root .body--dark & {
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }
}

.comment-rich-tool {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: #495057;
  cursor: pointer;

  &:hover {
    background-color: #f1f3f5;
  }

  &.is-active {
    background-color: rgba($primary, 0.12);
    color: $primary;
  }

  @at-root .body--dark & {
    color: rgba(255, 255, 255, 0.7);

    &:hover {
      background-color: rgba(255, 255, 255, 0.08);
    }
  }
}

.comment-rich-linkbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-bottom: 1px solid #e9ecef;
  background-color: #f8f9fa;

  @at-root .body--dark & {
    border-bottom-color: rgba(255, 255, 255, 0.08);
    background-color: rgba(255, 255, 255, 0.03);
  }
}

.comment-rich-linkbar-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-inline-start: auto;
}

.comment-rich-linkbar-icon {
  color: #868e96;
}

.comment-rich-linkbar-input {
  flex: 1 1 100px;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 1px solid #ced4da;
  border-radius: 4px;
  outline: 0;
  background: #fff;
  color: inherit;
  font: inherit;
  font-size: 13px;

  &:focus {
    border-color: $primary;
  }

  @at-root .body--dark & {
    border-color: rgba(255, 255, 255, 0.15);
    background: transparent;
  }
}

.comment-rich-linkbar-btn {
  height: 28px;
  padding: 0 10px;
  border: 1px solid #ced4da;
  border-radius: 4px;
  background: #fff;
  color: #495057;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;

  &:hover {
    background-color: #f1f3f5;
  }

  &.is-primary {
    border-color: $primary;
    background-color: $primary;
    color: #fff;

    &:hover {
      filter: brightness(0.95);
    }
  }

  @at-root .body--dark & {
    border-color: rgba(255, 255, 255, 0.15);
    background: transparent;
    color: inherit;
  }
}

.comment-rich-preview-btn {
  gap: 4px;
  width: auto;
  padding: 0 8px;
  font: inherit;
  font-size: 12.5px;
}

// -> A reply box in the sidebar is too narrow for the word beside every tool: the eye alone there
@container (max-width: 380px) {
  .comment-rich-preview-btn {
    width: 26px;
    padding: 0;
  }

  .comment-rich-preview-label {
    display: none;
  }
}

// -> The margin's card is narrower still: every tool a little tighter, so the row stays one row
@container (max-width: 310px) {
  .comment-rich-tool,
  .comment-rich-preview-btn {
    width: 23px;
  }

  .comment-rich-sep {
    margin: 0 2px;
  }
}

.comment-rich-preview {
  padding: 8px 10px;
  font-size: 13.5px;
  line-height: 1.55;
}

.comment-rich-sep {
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background-color: #dee2e6;
}

.comment-rich-surface {
  display: flex;
  flex-direction: column;
  max-height: 60vh;
  overflow-y: auto;
  resize: vertical;
  cursor: text;

  .ProseMirror {
    flex: 1;
    padding: 8px 10px;
    outline: none;
    font-size: 13.5px;
    line-height: 1.55;
    white-space: pre-wrap;
    word-wrap: break-word;

    > * + * {
      margin-top: 6px;
    }

    p {
      margin: 0;
    }

    ul,
    ol {
      margin: 0;
      padding-inline-start: 22px;
    }

    // -> The reset clears list markers everywhere; a list here has to look like one
    ul {
      list-style: disc;
    }

    ol {
      list-style: decimal;
    }

    blockquote {
      margin: 0;
      padding-inline-start: 10px;
      border-left: 3px solid #dee2e6;
      color: #495057;
    }

    code {
      padding: 1px 4px;
      border-radius: 3px;
      background-color: #f1f3f5;
      color: #c92a2a;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.9em;
    }

    pre {
      margin: 0;
      padding: 8px 10px;
      border-radius: 4px;
      background-color: #f1f3f5;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12.5px;
      white-space: pre-wrap;

      code {
        padding: 0;
        background: none;
        color: inherit;
      }
    }

    a {
      color: $primary;
      text-decoration: underline;
    }

    .is-placeholder::before {
      content: attr(data-placeholder);
      float: left;
      height: 0;
      color: #adb5bd;
      pointer-events: none;
    }

    @at-root .body--dark & {
      code,
      pre {
        background-color: rgba(255, 255, 255, 0.08);
      }

      code {
        color: #ffa8a8;
      }
    }
  }
}
</style>
