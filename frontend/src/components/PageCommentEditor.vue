<template>
  <div class="page-comment-editor">
    <div class="flex items-center gap-1 pb-2" v-if="showCounter">
      <w-space />
      <!--
        Only once it matters. A counter that starts at "8000 left" is a warning about a limit nobody
        is near; what a reader needs is to be told before they lose a paragraph to it.
      -->
      <div
        class="text-caption"
        :class="charsLeft < 0 ? `text-negative` : `text-grey-6`"
        v-if="showCounter">
        {{ t('common.comments.charsLeft', { count: charsLeft }) }}
      </div>
    </div>
    <!--
      `position: relative` so the mention menu can be pinned to the box. The menu is positioned
      against the editor rather than the caret: a popup that follows the caret through a wrapping
      textarea needs a mirrored copy of it to measure against, which is a great deal of machinery for
      a list of eight names.
    -->
    <div ref="wrapEl" class="relative">
      <comment-rich-input
        ref="inputEl"
        :rows="rows"
        :model-value="modelValue"
        :placeholder="placeholder"
        :disable="busy"
        :on-key="onKeydown"
        @update:model-value="onInput" />
      <!--
        The people the `@` being typed can name, as Confluence lists them: face, name, then the handle
        that is what actually goes into the text. Nobody matching says why rather than staying shut --
        only somebody who has picked a handle can be mentioned (see `.claude/rules/comments.md`).
      -->
      <div
        class="page-comment-mentions"
        :style="state.mentionPos"
        v-if="state.mentions.length > 0 || state.mentionsEmpty"
        role="listbox">
        <button
          v-for="(target, idx) of state.mentions"
          :key="target.id"
          type="button"
          role="option"
          class="page-comment-mention"
          :class="{ 'is-active': idx === state.mentionIndex }"
          :aria-selected="idx === state.mentionIndex"
          @mousedown.prevent="pickMention(target)">
          <w-avatar size="24px" :color="avatarColorFor(target.id)" text-color="white">
            <span class="text-xs">{{ (target.name || '?').charAt(0).toUpperCase() }}</span>
          </w-avatar>
          <span class="min-w-0 flex-1 truncate font-medium">{{ target.name }}</span>
          <span class="shrink-0 text-caption text-grey-6">@{{ target.handle }}</span>
        </button>
        <div v-if="state.mentions.length < 1" class="page-comment-mentions-empty">
          {{ t('common.comments.mentionNone') }}
        </div>
      </div>
    </div>
    <!--
      The two fields a guest has to fill in, under the box rather than over it: what somebody came
      here to do is write, and being asked for a name before they have written anything is a form
      standing between them and the thing they meant to do.
    -->
    <div class="flex flex-wrap gap-2 pt-2" v-if="guest">
      <div class="flex-1" style="min-width: min(220px, 100%)">
        <w-input
          dense
          hide-bottom-space
          :model-value="authorName"
          :label="t(`common.comments.fieldName`)"
          :disable="busy"
          @update:model-value="$emit(`update:authorName`, $event)" />
      </div>
      <div class="flex-1" style="min-width: min(220px, 100%)">
        <w-input
          dense
          type="email"
          :model-value="authorEmail"
          :label="t(`common.comments.fieldEmail`)"
          :hint="t(`common.comments.fieldEmailHint`)"
          :disable="busy"
          @update:model-value="$emit(`update:authorEmail`, $event)" />
      </div>
    </div>
    <!-- -> Whatever the caller has to show between the box and the buttons that act on it all: the
            annotations a comment is about to be posted with -->
    <slot />
    <div class="flex items-center gap-2 pt-2">
      <w-space />
      <w-btn
        v-if="cancelable"
        flat
        no-caps
        color="grey"
        :label="cancelLabel || t(`common.actions.cancel`)"
        :disable="busy"
        @click="$emit(`cancel`)" />
      <w-btn
        unelevated
        no-caps
        color="primary"
        :size="compact ? `12px` : undefined"
        :icon="compact ? undefined : `la:comment`"
        :label="submitLabel"
        :loading="busy"
        :disable="!canSubmit"
        @click="submit" />
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { debounce } from 'es-toolkit/function'

import { useSiteStore } from '@/stores/site'
import { useUserStore } from '@/stores/user'

import CommentRichInput from '@/components/CommentRichInput.vue'
import { avatarColorFor } from '@/helpers/avatarColors'
import { ownText } from '@/helpers/commentThreads'

/**
 * The box a comment is written in: a formatting editor that stores markdown, and the `@` completion.
 *
 * Used three times over on a talk page — the new comment at the bottom, a reply under a thread, and
 * a comment being edited in place — so everything about which of those it is comes in as a prop and
 * nothing about it is decided here.
 */
const props = defineProps({
  modelValue: {
    type: String,
    default: ''
  },
  placeholder: {
    type: String,
    default: ''
  },
  submitLabel: {
    type: String,
    required: true
  },
  /** Shows the name and email fields, which are required of somebody with no account. */
  guest: {
    type: Boolean,
    default: false
  },
  authorName: {
    type: String,
    default: ''
  },
  authorEmail: {
    type: String,
    default: ''
  },
  /** Only the box and its buttons, for a narrow card: no Write / Preview switch and no markdown hint. */
  compact: {
    type: Boolean,
    default: false
  },
  /** A reply and an edit can be abandoned; the box at the bottom of the page cannot. */
  cancelable: {
    type: Boolean,
    default: false
  },
  /** What the button that abandons the box says, where Cancel is not the word for it. */
  cancelLabel: {
    type: String,
    default: ''
  },
  /**
   * Whether the box may be submitted empty, which a comment may be only when its annotations say what
   * it has to say. The length limit still applies.
   */
  allowEmpty: {
    type: Boolean,
    default: false
  },
  busy: {
    type: Boolean,
    default: false
  },
  rows: {
    type: [String, Number],
    default: 4
  }
})

const emit = defineEmits([
  'update:modelValue',
  'update:authorName',
  'update:authorEmail',
  'submit',
  'cancel'
])

// STORES

const siteStore = useSiteStore()
const userStore = useUserStore()

// I18N

const { t } = useI18n()

// DATA

const inputEl = ref(null)
const wrapEl = ref(null)

const state = reactive({
  /** The handles offered for the `@` being typed, empty whenever the menu is closed. */
  mentions: [],
  mentionIndex: 0,
  /** Asked, and nobody matched: the menu stays open to say so. */
  mentionsEmpty: false,
  /** Where in the text the `@` of the word being completed sits. */
  mentionStart: -1,
  /** Where the menu sits: beside the `@` being typed, as Confluence's does. */
  mentionPos: {}
})

// COMPUTED

const maxLength = computed(() => siteStore.comments.maxLength || 8000)
const charsLeft = computed(() => maxLength.value - props.modelValue.length)

/** Shown for the last tenth of the allowance, and from then on. See the template. */
const showCounter = computed(() => charsLeft.value <= maxLength.value / 10)

const canSubmit = computed(() => {
  // -> Something of one's own: a quote and a mention put in for a reply are not a reply yet
  const tooShort = !props.allowEmpty && ownText(props.modelValue).length < 1
  if (props.busy || tooShort || charsLeft.value < 0) {
    return false
  }
  // -> A guest has two more fields to fill in, and the button says so by staying off until they are
  return !props.guest || (props.authorName.trim().length > 0 && props.authorEmail.trim().length > 0)
})

// METHODS

/**
 * Each line's stray spaces off, and runs of blank lines down to one -- but not inside a code block, and
 * not the indent of a list item, where the spaces are what nests it.
 */
function tidy(markdown) {
  let inFence = false
  const lines = markdown.split('\n').map((line) => {
    if (/^\s*```/.test(line)) {
      inFence = !inFence
      return line.trim()
    }
    if (inFence) {
      return line
    }
    // -> A line that is only a line break (`\`, Shift+Enter on an empty line) is a blank line
    if (/^\s*\\\s*$/.test(line)) {
      return ''
    }
    return /^\s+([-+*]|\d+\.)\s/.test(line) ? line.trimEnd() : line.trim()
  })
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .replace(/(\s*\\)+$/, '')
    .trim()
}

/** Posted trimmed: the model is set first, and the caller reads it in its submit handler. */
function submit() {
  if (!canSubmit.value) {
    return
  }
  const trimmed = tidy(props.modelValue)
  if (trimmed !== props.modelValue) {
    emit('update:modelValue', trimmed)
  }
  emit('submit')
}

function closeMentions() {
  state.mentionsEmpty = false
  state.mentions = []
  state.mentionIndex = 0
  state.mentionStart = -1
}

const MENTION_MENU_WIDTH = 300
const MENTION_MENU_HEIGHT = 240

/** Pin the menu under the caret, or over it where the window has no room below. */
function placeMentions() {
  const caret = inputEl.value?.caretRect()
  const wrap = wrapEl.value?.getBoundingClientRect()
  if (!caret || !wrap) {
    state.mentionPos = {}
    return
  }
  const left = Math.max(0, Math.min(caret.left - wrap.left, wrap.width - MENTION_MENU_WIDTH))
  // -> About 40px a row, so a short list is not flipped for room a long one would need
  const height = Math.min(MENTION_MENU_HEIGHT, Math.max(1, state.mentions.length) * 40 + 8)
  const below = caret.bottom + height + 8 <= window.innerHeight
  state.mentionPos = below
    ? { left: `${left}px`, top: `${caret.bottom - wrap.top + 4}px`, bottom: 'auto' }
    : { left: `${left}px`, top: 'auto', bottom: `${wrap.bottom - caret.top + 4}px` }
}

/** The `@word` the caret is sitting in, if it is sitting in one. */
function mentionUnderCaret() {
  return inputEl.value?.mentionUnderCaret() ?? null
}

/**
 * Ask the server which handles start with what has been typed.
 *
 * Debounced, and never asked at all for somebody who is not signed in: the endpoint needs a session,
 * since a list of handles answered to anybody would be a way to enumerate the wiki's users. A guest
 * can still type a handle they know — it resolves when the comment is drawn.
 */
const fetchMentions = debounce(async (query, start) => {
  try {
    const results = await API_CLIENT.get(`sites/${siteStore.id}/comments/mentions`, {
      searchParams: { q: query }
    }).json()
    // -> The caret may have moved on while this was in flight, in which case its answer is stale
    if (state.mentionStart !== start) {
      return
    }
    state.mentions = results ?? []
    state.mentionsEmpty = state.mentions.length < 1
    state.mentionIndex = 0
    placeMentions()
  } catch {
    closeMentions()
  }
}, 200)

function onInput(value) {
  emit('update:modelValue', value)
  if (!userStore.authenticated) {
    return
  }
  // -> After the model has been written, so that the caret and the text agree about what was typed
  nextTick(() => {
    const mention = mentionUnderCaret()
    if (!mention) {
      closeMentions()
      return
    }
    state.mentionStart = mention.start
    fetchMentions(mention.query, mention.start)
  })
}

/** Put a handle into the text in place of the `@word` that was being typed. */
function pickMention(target) {
  if (state.mentionStart < 0) {
    return
  }
  inputEl.value?.replaceToCaret(state.mentionStart, `@${target.handle} `)
  closeMentions()
}

/**
 * The keys the mention menu owns while it is open, and nothing else.
 *
 * `preventDefault` only where the menu actually acts, so that a reader who is not completing
 * anything keeps every key the textarea normally has — Enter above all, which in a comment box is a
 * new line and not a submit.
 */
function onKeydown(ev) {
  // -> The "nobody by that name" note goes on Escape, as the list would
  if (state.mentionsEmpty && ev.key === 'Escape') {
    closeMentions()
    return true
  }
  if (state.mentions.length < 1) {
    return false
  }
  switch (ev.key) {
    case 'ArrowDown':
      state.mentionIndex = (state.mentionIndex + 1) % state.mentions.length
      return true
    case 'ArrowUp':
      state.mentionIndex = (state.mentionIndex - 1 + state.mentions.length) % state.mentions.length
      return true
    case 'Enter':
    case 'Tab':
      pickMention(state.mentions[state.mentionIndex])
      return true
    case 'Escape':
      closeMentions()
      return true
  }
  return false
}

// EXPOSED

defineExpose({
  /** @param {FocusOptions} [options] Passed on -- `preventScroll` for a caller doing its own scrolling. */
  focus: (options) => inputEl.value?.focus(options)
})
</script>

<style lang="scss">
.page-comment-mentions {
  position: absolute;
  z-index: 10;
  width: 300px;
  max-width: 100%;
  max-height: 240px;
  overflow-y: auto;
  padding: 4px;
  border-radius: 8px;
  border: 1px solid #dee2e6;
  background-color: #fff;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);

  .body--dark & {
    border-color: #4a4a46;
    background-color: #2b2b29;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
  }
}

.page-comment-mentions-empty {
  padding: 8px 12px;
  color: #868e96;
  font-size: 12.5px;
  line-height: 1.4;
}

.page-comment-mention {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  font: inherit;

  &:hover,
  &.is-active {
    background-color: rgba($primary, 0.1);
  }
}
</style>
