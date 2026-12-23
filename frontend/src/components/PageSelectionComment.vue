<template>
  <!--
    Teleported, as the annotator's card is, so that `position: fixed` means the window rather than a
    column a view transition may have given a transform.
  -->
  <teleport to="body">
    <!-- -> The offer, a small toolbar over the selection the reader just made -->
    <div
      v-if="state.offer && !state.draft"
      class="page-selection-comment-offer"
      :style="state.offerStyle"
      @pointerdown.prevent>
      <button type="button" class="page-selection-comment-offer-btn" @click="startDraft">
        <w-icon name="la:comment-medical" size="18px" />
        <span>{{ t('common.comments.commentOnSelection') }}</span>
      </button>
    </div>
    <!-- -> The note, once the offer is taken: posted on its own, as a comment of one annotation -->
    <div
      v-if="state.draft"
      ref="cardEl"
      class="page-selection-comment-card"
      :style="state.cardStyle"
      @keydown.esc.stop="discard">
      <div class="page-selection-comment-author">
        <w-avatar size="28px" :color="avatarColorFor(userStore.id)" text-color="white">
          <img v-if="userStore.hasAvatar" :src="`/_user/${userStore.id}/avatar`" alt="" />
          <span v-else>{{ (userStore.name || '?').trim().charAt(0).toUpperCase() }}</span>
        </w-avatar>
        <span class="truncate">{{ userStore.name }}</span>
      </div>
      <div class="page-annotation-quote page-selection-comment-quote">
        {{ state.draft.anchor.exact }}
      </div>
      <textarea
        ref="noteInput"
        class="page-selection-comment-input"
        rows="3"
        :placeholder="t(`common.comments.annotationNotePlaceholder`)"
        :aria-label="t(`common.comments.annotationNotePlaceholder`)"
        :disabled="state.busy"
        v-model="state.draft.note"
        @keydown.ctrl.enter="post"
        @keydown.meta.enter="post" />
      <div class="page-selection-comment-actions">
        <span class="page-selection-comment-hint">{{ t('common.comments.postShortcut') }}</span>
        <w-btn
          flat
          no-caps
          color="grey-8"
          :label="t(`common.actions.cancel`)"
          :disable="state.busy"
          @click="discard" />
        <w-btn
          unelevated
          no-caps
          color="primary"
          :label="t(`common.comments.commentOnSelection`)"
          :loading="state.busy"
          :disable="!draftIsValid"
          @click="post" />
      </div>
    </div>
  </teleport>
</template>

<script setup>
import { computed, markRaw, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { notify } from '@/composables/notify'

import { usePageStore } from '@/stores/page'
import { useSiteStore } from '@/stores/site'
import { useUserStore } from '@/stores/user'

import { apiErrorMessage } from '@/helpers/apiError'
import { avatarColorFor } from '@/helpers/avatarColors'
import {
  HIGHLIGHTS,
  QUOTE_MAX_LENGTH,
  describeRange,
  indexText,
  locateAnchor,
  paintHighlight,
  placeBeside,
  selectedRangeIn
} from '@/helpers/annotations'

/**
 * Commenting on a passage straight from the article: select it, take the Comment button that appears
 * beside it, write a note, post. The quick path to what New Annotation does for several passages at
 * once -- the same anchor, the same endpoint, one annotation and no comment text of its own.
 *
 * Mounted by `pages/Index.vue` over the article, for a signed-in reader who may comment on the page,
 * and never while the annotator is open: that one owns the selection then.
 */
const props = defineProps({
  /** The element the article was rendered into. */
  root: {
    type: Object,
    default: null
  },
  /** Bumped when the article's elements change under the same text. See `PageAnnotationsLayer.vue`. */
  contentRevision: {
    type: Number,
    default: 0
  },
  /**
   * No toolbar of its own over a selection: the host offers Comment itself and calls
   * `commentOnSelection` -- the editor, whose own menu already sits over every selection.
   */
  offerless: {
    type: Boolean,
    default: false
  },
  /**
   * The page as last saved, where the article in `root` may be ahead of it -- an editor's document.
   * A passage that is not in it cannot be commented on: the comment would be found nowhere once the
   * editor closed without saving, so `unsaved` is emitted instead of opening the card.
   */
  savedRoot: {
    type: Object,
    default: null
  }
})

const emit = defineEmits(['posted', 'unsaved'])

/** As `ANNOTATION_NOTE_MAX_LENGTH` on the server. */
const NOTE_MAX_LENGTH = 2000

const OFFER_WIDTH = 116

const pageStore = usePageStore()
const siteStore = useSiteStore()
const userStore = useUserStore()

const { t } = useI18n()

const cardEl = ref(null)
const noteInput = ref(null)

const state = reactive({
  /** The passage selected, described and with its range (`markRaw`), while the button is offered. */
  offer: null,
  offerStyle: {},
  /** The offer taken: `{ anchor, range, note }`. */
  draft: null,
  cardStyle: {},
  busy: false
})

const draftIsValid = computed(() => {
  const length = state.draft?.note.trim().length ?? 0
  return length > 0 && length <= NOTE_MAX_LENGTH
})

function paint() {
  paintHighlight(HIGHLIGHTS.draft, state.draft ? [state.draft.range] : [])
}

/** The selection settles after the event, hence the turn of the loop before reading it. */
function onPointerUp(ev) {
  if (props.offerless || state.draft || cardEl.value?.contains(ev.target)) {
    return
  }
  setTimeout(readSelection, 0)
}

function onKeyUp(ev) {
  if (ev.key === 'Shift') {
    onPointerUp(ev)
  }
}

function readSelection() {
  const range = selectedRangeIn(props.root)
  const described = range ? describeRange(indexText(props.root), range) : null
  if (!described || described.anchor.exact.length > QUOTE_MAX_LENGTH) {
    state.offer = null
    return
  }
  state.offer = { anchor: described.anchor, range: markRaw(described.range) }
  placeOffer()
}

/** Centred just above the selection's first line, where the reader's eye already is, kept inside the window. */
function placeOffer() {
  const first = state.offer?.range.getClientRects()[0]
  if (!first) {
    state.offer = null
    return
  }
  const centre = (first.left + first.right) / 2 - OFFER_WIDTH / 2
  const left = Math.max(8, Math.min(centre, window.innerWidth - OFFER_WIDTH - 8))
  const top = first.top > 56 ? first.top - 48 : first.bottom + 10
  state.offerStyle = { left: `${left}px`, top: `${top}px` }
}

/** Start a comment on what is selected now. For an `offerless` host. */
function commentOnSelection() {
  readSelection()
  if (
    state.offer &&
    props.savedRoot &&
    !locateAnchor(indexText(props.savedRoot), state.offer.anchor)
  ) {
    state.offer = null
    emit('unsaved')
    return
  }
  startDraft()
}

function startDraft() {
  if (!state.offer) {
    return
  }
  state.draft = { ...state.offer, note: '' }
  state.offer = null
  window.getSelection()?.removeAllRanges()
  paint()
  nextTick(() => {
    placeCard()
    noteInput.value?.focus({ preventScroll: true })
  })
}

function placeCard() {
  if (state.draft) {
    state.cardStyle = placeBeside(state.draft.range, { height: cardEl.value?.offsetHeight })
  }
}

function discard() {
  state.draft = null
  paint()
}

async function post() {
  if (!draftIsValid.value || state.busy) {
    return
  }
  state.busy = true
  try {
    const comment = await API_CLIENT.post(`sites/${siteStore.id}/pages/${pageStore.id}/comments`, {
      json: {
        content: '',
        annotations: [{ note: state.draft.note.trim(), anchor: state.draft.anchor }]
      }
    }).json()
    state.draft = null
    paint()
    notify({ type: 'positive', message: t('common.comments.postSuccess') })
    emit('posted', comment.annotations?.[0]?.id ?? null)
  } catch (err) {
    notify({
      type: 'negative',
      message: t('common.comments.postFailed'),
      caption: apiErrorMessage(err),
      timeout: 10000
    })
  }
  state.busy = false
}

function onViewportChange() {
  if (state.draft) {
    placeCard()
  } else if (state.offer) {
    placeOffer()
  }
}

/* -> The article's elements changed under the same text: find the draft's passage again by it */
watch(
  () => props.contentRevision,
  () => {
    if (!props.root || !state.draft) {
      return
    }
    const range = locateAnchor(indexText(props.root), state.draft.anchor)
    if (range) {
      state.draft.range = markRaw(range)
      paint()
    }
  },
  { flush: 'post' }
)

onMounted(() => {
  document.addEventListener('pointerup', onPointerUp)
  document.addEventListener('keyup', onKeyUp)
  document.addEventListener('scroll', onViewportChange, { capture: true, passive: true })
  window.addEventListener('resize', onViewportChange)
})

defineExpose({ commentOnSelection })

onBeforeUnmount(() => {
  document.removeEventListener('pointerup', onPointerUp)
  document.removeEventListener('keyup', onKeyUp)
  document.removeEventListener('scroll', onViewportChange, { capture: true })
  window.removeEventListener('resize', onViewportChange)
  paintHighlight(HIGHLIGHTS.draft, [])
})
</script>

<style lang="scss">
/* -> A small toolbar over the selection, white with a pointer down at the text */
.page-selection-comment-offer {
  position: fixed;
  z-index: 2001;
  width: 116px;
  padding: 4px;
  border: 1px solid #dee2e6;
  border-radius: 8px;
  background-color: #fff;
  box-shadow:
    0 8px 12px rgba(9, 30, 66, 0.15),
    0 0 1px rgba(9, 30, 66, 0.31);
  animation: page-selection-comment-pop 0.12s var(--ease-standard);

  &::after {
    content: '';
    position: absolute;
    bottom: -6px;
    left: 50%;
    width: 10px;
    height: 10px;
    border-right: 1px solid #dee2e6;
    border-bottom: 1px solid #dee2e6;
    background-color: #fff;
    transform: translateX(-50%) rotate(45deg);
  }

  @at-root .body--dark & {
    border-color: rgba(255, 255, 255, 0.12);
    background-color: $dark-2;

    &::after {
      border-color: rgba(255, 255, 255, 0.12);
      background-color: $dark-2;
    }
  }
}

.page-selection-comment-offer-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  height: 32px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: #495057;
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;

  .w-icon {
    color: var(--q-primary);
  }

  &:hover {
    background-color: #f1f3f5;
    color: #212529;
  }

  &:focus-visible {
    outline: 2px solid var(--q-primary);
    outline-offset: 1px;
  }

  @at-root .body--dark & {
    color: rgba(255, 255, 255, 0.85);

    &:hover {
      background-color: rgba(255, 255, 255, 0.08);
      color: #fff;
    }
  }
}

@keyframes page-selection-comment-pop {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .page-selection-comment-offer {
    animation: none;
  }
}

/*
  The note card, as the annotator's (`PageAnnotator.vue`) -- restated rather than borrowed, since that
  stylesheet arrives only with the annotator, which is loaded on demand.
*/
.page-selection-comment-card {
  position: fixed;
  z-index: 2001;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  border: 1px solid #dee2e6;
  border-radius: 8px;
  background-color: #fff;
  box-shadow:
    0 12px 24px rgba(9, 30, 66, 0.15),
    0 0 1px rgba(9, 30, 66, 0.31);
  color: #212529;
  font-size: 14px;

  @at-root .body--dark & {
    border-color: rgba(255, 255, 255, 0.1);
    background-color: $dark-2;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
    color: rgba(255, 255, 255, 0.87);
  }
}

.page-selection-comment-author {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-weight: 600;
}

.page-selection-comment-quote {
  margin: 0;
}

.page-selection-comment-input {
  width: 100%;
  min-height: 76px;
  padding: 8px 10px;
  border: 1px solid #dee2e6;
  border-radius: 4px;
  background-color: #fff;
  color: inherit;
  font: inherit;
  line-height: 1.5;
  resize: vertical;
  outline: none;
  transition:
    border-color 0.15s var(--ease-standard),
    box-shadow 0.15s var(--ease-standard);

  &::placeholder {
    color: #adb5bd;
  }

  &:focus {
    border-color: var(--q-primary);
    box-shadow: 0 0 0 1px var(--q-primary);
  }

  @at-root .body--dark & {
    border-color: rgba(255, 255, 255, 0.16);
    background-color: rgba(255, 255, 255, 0.04);
  }
}

.page-selection-comment-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.page-selection-comment-hint {
  margin-inline-end: auto;
  overflow: hidden;
  color: #868e96;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;

  @at-root .body--dark & {
    color: rgba(255, 255, 255, 0.5);
  }
}
</style>
