<template>
  <!--
    The margin: every annotation still in the article as a card in a column beside it, each level with
    its passage and pushed down (or, above the one in focus, up) only as far as it takes to clear the
    card before it. Inside the scrolling column rather than teleported, so the cards scroll with their
    passages without being placed again on every scroll. Wide windows only -- see `marginMode`.
  -->
  <div v-if="marginMode" ref="railEl" class="page-annotations-rail">
    <!-- -> Which threads the margin shows: the open ones to work through, or what was settled -->
    <div
      class="page-annotations-rail-filter"
      role="radiogroup"
      :aria-label="t('common.comments.filterLabel')">
      <button
        v-for="choice of FILTERS"
        :key="choice"
        type="button"
        role="radio"
        class="page-annotations-rail-filter-btn"
        :class="{ 'is-active': state.filter === choice }"
        :aria-checked="state.filter === choice"
        @click="setFilter(choice)">
        {{ t(`common.comments.filter.${choice}`) }}
        <span class="page-annotations-rail-filter-count">{{ filterCounts[choice] }}</span>
      </button>
    </div>
    <div v-if="shownItems.length === 0" class="page-annotations-rail-empty">
      {{ t(`common.comments.filterEmpty.${state.filter}`) }}
    </div>
    <div
      v-for="item of shownItems"
      :key="item.annotation.id"
      :ref="(el) => setCardRef(item.annotation.id, el)"
      class="page-annotations-rail-card"
      :class="{
        'is-focused': item.annotation.id === state.openId,
        'is-resolved': Boolean(item.annotation.resolvedAt)
      }"
      :style="{ top: `${state.railTops[item.annotation.id] ?? 0}px` }"
      @click="openFromCard(item)">
      <!-- -> In focus: the whole conversation, to read and answer without leaving the article -->
      <page-annotation-thread
        v-if="item.annotation.id === state.openId"
        :item="item"
        :mentions="state.mentions"
        @changed="load"
        @view-comment="viewComment" />
      <!-- -> Otherwise a summary: enough to tell the threads apart and see which have moved -->
      <template v-else>
        <page-comment-labels v-if="item.comment.labels.length > 0" :comment="item.comment" />
        <div class="flex items-center gap-2" :class="{ 'pt-1': item.comment.labels.length > 0 }">
          <w-avatar size="22px" :color="avatarColorFor(item.comment.authorId)" text-color="white">
            <img
              v-if="item.comment.authorHasAvatar"
              :src="`/_user/${item.comment.authorId}/avatar`"
              alt="" />
            <span v-else>{{
              (item.comment.authorName || '?').trim().charAt(0).toUpperCase()
            }}</span>
          </w-avatar>
          <div class="min-w-0 truncate text-body2 font-medium">{{ item.comment.authorName }}</div>
          <w-space />
          <div class="shrink-0 text-caption text-grey-6">
            {{ relativeDate(item.comment.createdAt) }}
          </div>
        </div>
        <div
          class="page-comment-body page-annotations-rail-note"
          v-html="renderComment(item.annotation.note, state.mentions)" />
        <div class="page-annotation-popup-state" v-if="item.annotation.resolvedAt">
          <w-icon name="la:check-circle" size="1.1em" />
          {{
            item.annotation.resolvedByName
              ? t('common.comments.annotationResolvedBy', {
                  name: item.annotation.resolvedByName
                })
              : t('common.comments.annotationResolved')
          }}
        </div>
        <div class="page-annotations-rail-meta" v-if="summaryOf(item)">
          <span v-if="item.replies.length > 0">
            <w-icon name="la:comment" size="1.1em" />
            {{ t('common.comments.repliesCount', item.replies.length) }}
          </span>
          <span v-for="r of item.comment.reactions" :key="r.emoji">
            {{ r.emoji }} {{ r.users.length }}
          </span>
        </div>
      </template>
    </div>
  </div>
  <!--
    The conversation of the annotation that was clicked, beside its passage, where there is no margin
    to show it in. Teleported, as the annotator's card is, so that `position: fixed` means the window.
  -->
  <teleport to="body">
    <div
      v-if="openItem && !marginMode"
      ref="cardEl"
      class="page-annotation-popup"
      role="dialog"
      :aria-label="t(`common.comments.annotationsTitle`)"
      :style="state.cardStyle"
      @keydown.esc.stop="close">
      <div class="flex justify-end">
        <w-btn
          flat
          round
          dense
          size="sm"
          color="grey"
          icon="la:times"
          :aria-label="t(`common.actions.close`)"
          @click="close" />
      </div>
      <page-annotation-thread
        :item="openItem"
        :mentions="state.mentions"
        @changed="load"
        @view-comment="viewComment" />
    </div>
  </teleport>
</template>

<script setup>
import { computed, markRaw, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { notify } from '@/composables/notify'

import { usePageStore } from '@/stores/page'
import { useSiteStore } from '@/stores/site'

import { apiErrorMessage } from '@/helpers/apiError'
import { avatarColorFor } from '@/helpers/avatarColors'
import { shareLiveComments } from '@/helpers/commentThreads'
import { relativeDate } from '@/helpers/datetime'
import {
  HIGHLIGHTS,
  indexText,
  locateAnchor,
  paintHighlight,
  placeBeside,
  rangeContainsPoint,
  scrollRangeIntoView
} from '@/helpers/annotations'
import { renderComment } from '@/renderers/comment'

import PageAnnotationThread from '@/components/PageAnnotationThread.vue'
import PageCommentLabels from '@/components/PageCommentLabels.vue'

/**
 * Every annotation on the page, painted over the article at once: View All Annotations, from the
 * Talk view's column, and what "Show in the article" beside a single annotation turns on too.
 *
 * Mounted by `pages/Index.vue` for as long as it is switched on, whichever view is on screen -- it
 * stays on until the reader turns it off from the Talk view -- and drawing only while the article is.
 *
 * **It loads the discussion itself** rather than borrowing the Talk view's, which is unmounted the
 * moment the reader comes back to the article. And it loads it again every time they do, since what
 * they came back from is where annotations are resolved and deleted.
 *
 * **A highlight cannot be clicked.** The Custom Highlight API paints a range without putting anything
 * in the article -- which is the point of it (`helpers/annotations.js`) -- so there is no element for
 * a click to land on. A click on the article is matched against the boxes of every passage instead,
 * and the pointer is turned into a hand over one the same way.
 */
const props = defineProps({
  /** The element the article was rendered into. */
  root: {
    type: Object,
    default: null
  },
  /** Whether the article is the view on screen. Nothing is painted or open while it is not. */
  active: {
    type: Boolean,
    default: false
  },
  /** Whether a click on a passage opens its note -- not while passages are being picked for a new comment. */
  interactive: {
    type: Boolean,
    default: true
  },
  /** An annotation to bring into view with its note open, as soon as it has been found. */
  revealId: {
    type: String,
    default: null
  },
  /**
   * Bumped when the article's ELEMENTS change under the same render -- glossary terms linked or
   * unlinked (`helpers/glossaryLinker.js`). The text is the same, but a range that started or ended
   * inside a word that was wrapped has been stretched to the edge of it, so every passage is found again.
   */
  contentRevision: {
    type: Number,
    default: 0
  },
  /** Whether a wide window may show the margin; off while the Talk sidebar takes that side. */
  margin: {
    type: Boolean,
    default: true
  }
})

const emit = defineEmits(['revealed', 'view-comment'])

// STORES

const pageStore = usePageStore()
const siteStore = useSiteStore()

// I18N

const { t } = useI18n()

// DATA

const cardEl = ref(null)
const railEl = ref(null)

/** The window width from which the article keeps a margin for the cards. Narrower, the popup. */
const MARGIN_MIN_WIDTH = 1280
/** Clear space between two cards in the margin. */
const RAIL_GAP = 8
/** Room at the top of the margin for the filter, which no card is pushed up into. */
const RAIL_HEAD = 44
/** How long a passage flashes when its card is clicked. */
const FLASH_MS = 900

const FILTERS = ['open', 'resolved', 'all']

/** The margin's cards as drawn, by annotation id -- measured to stack them. Not reactive. */
const railCards = new Map()

let rootObserver = null

const state = reactive({
  /** Every comment on the page, for previewing a link from one to another. */
  comments: [],
  /** The window is wide enough for a margin. */
  isWide: window.innerWidth >= MARGIN_MIN_WIDTH,
  /** Where each card in the margin sits, by annotation id, in pixels from the top of the margin. */
  railTops: {},
  loaded: false,
  /**
   * One entry per annotation: the annotation, the comment it was posted in and the replies under that
   * comment (its thread), and where the passage is. `range` is `markRaw` for the reason the
   * annotator's are, and null for a passage no longer found.
   */
  items: [],
  mentions: [],
  /** The annotation whose note is open. */
  openId: null,
  cardStyle: {},
  /** Which threads the margin shows and the article highlights: one of `FILTERS`. */
  filter: 'open'
})

shareLiveComments(() => state.comments)

let flashTimer = 0

/** The last frame a hover test was asked for, so a burst of movement costs one test a frame. */
let hoverFrame = 0

// COMPUTED

const openItem = computed(() => state.items.find((item) => item.annotation.id === state.openId))

/** The annotations the margin shows: those still found in the article, in the order they appear. */
const railItems = computed(() =>
  state.items
    .filter((item) => item.range)
    .toSorted((a, b) => a.range.compareBoundaryPoints(Range.START_TO_START, b.range))
)

function passesFilter(item, filter = state.filter) {
  return filter === 'all' || (filter === 'resolved') === Boolean(item.annotation.resolvedAt)
}

/** The cards drawn: the margin's, through the filter -- plus the one open, which is never hidden under the reader. */
const shownItems = computed(() =>
  railItems.value.filter((item) => passesFilter(item) || item.annotation.id === state.openId)
)

const filterCounts = computed(() =>
  Object.fromEntries(
    FILTERS.map((f) => [f, railItems.value.filter((item) => passesFilter(item, f)).length])
  )
)

/**
 * Cards in a margin beside the article, rather than one popup at a time over it. On whenever any
 * passage is found, filtered out or not, so the filter stays there to switch back.
 */
const marginMode = computed(
  () => props.margin && props.active && state.isWide && railItems.value.length > 0
)

// METHODS

/** Whether a card has anything to say under its note: replies, reactions. */
function summaryOf(item) {
  return item.replies.length > 0 || item.comment.reactions.length > 0
}

function setCardRef(id, el) {
  if (el) {
    railCards.set(id, el)
  } else {
    railCards.delete(id)
  }
}

/**
 * Put every card level with its passage, then push apart the ones that would overlap: down from the
 * top, or -- with a card in focus -- that card exactly level and the rest pushed away from it both ways,
 * so the one being read never moves off its passage.
 */
function layoutRail() {
  if (!marginMode.value || !railEl.value) {
    return
  }
  const origin = railEl.value.getBoundingClientRect().top
  const entries = shownItems.value.map((item) => ({
    id: item.annotation.id,
    want: item.range.getBoundingClientRect().top - origin,
    height: railCards.get(item.annotation.id)?.offsetHeight ?? 80
  }))
  const tops = entries.map((e) => e.want)
  const focus = entries.findIndex((e) => e.id === state.openId)
  const start = Math.max(focus, 0)
  for (let i = start + 1; i < entries.length; i++) {
    tops[i] = Math.max(entries[i].want, tops[i - 1] + entries[i - 1].height + RAIL_GAP)
  }
  for (let i = start - 1; i >= 0; i--) {
    tops[i] = Math.min(entries[i].want, tops[i + 1] - entries[i].height - RAIL_GAP)
  }
  // -> Pushed up into the filter: start again from under it, downwards
  if (tops.length > 0 && tops[0] < RAIL_HEAD) {
    tops[0] = RAIL_HEAD
    for (let i = 1; i < entries.length; i++) {
      tops[i] = Math.max(tops[i], tops[i - 1] + entries[i - 1].height + RAIL_GAP)
    }
  }
  state.railTops = Object.fromEntries(entries.map((e, i) => [e.id, tops[i]]))
}

/** After the cards are drawn: they have to exist, at their own heights, to be stacked. */
function scheduleLayout() {
  nextTick(layoutRail)
}

async function load() {
  if (!pageStore.id) {
    return
  }
  try {
    const resp = await API_CLIENT.get(`sites/${siteStore.id}/pages/${pageStore.id}/comments`).json()
    state.mentions = resp?.mentions ?? []
    const comments = resp?.comments ?? []
    state.comments = comments
    state.items = comments.flatMap((comment) =>
      (comment.annotations ?? []).map((annotation) => ({
        annotation,
        comment,
        replies: comments.filter((c) => c.parentId === comment.id),
        commentId: comment.id,
        authorId: comment.authorId,
        range: null
      }))
    )
    // -> Found before saying so: what waits on `loaded` to reveal one needs to know where it is
    locateAll()
    state.loaded = true
  } catch (err) {
    notify({
      type: 'negative',
      message: t('common.comments.loadFailed'),
      caption: apiErrorMessage(err)
    })
  }
}

/** Find every passage in the article as it stands, with one walk of it for all of them. */
function locateAll() {
  if (!props.root) {
    return
  }
  const index = indexText(props.root)
  for (const item of state.items) {
    const range = locateAnchor(index, item.annotation.anchor)
    item.range = range ? markRaw(range) : null
  }
  // -> One whose passage has gone since it was opened has nothing left to be beside
  if (state.openId && !openItem.value?.range) {
    state.openId = null
  }
  paint()
  scheduleLayout()
}

/**
 * Paint them all, open ones and resolved ones apart, and the one whose note is open as itself rather
 * than as either -- so it stands out from the rest without two highlights stacked on the same text.
 */
function paint() {
  const showing = props.active
  const others = state.items.filter(
    (item) =>
      item.range && item.annotation.id !== state.openId && (!marginMode.value || passesFilter(item))
  )
  paintHighlight(
    HIGHLIGHTS.shown,
    showing ? others.filter((i) => !i.annotation.resolvedAt).map((i) => i.range) : []
  )
  paintHighlight(
    HIGHLIGHTS.resolved,
    showing ? others.filter((i) => i.annotation.resolvedAt).map((i) => i.range) : []
  )
  paintHighlight(HIGHLIGHTS.focus, showing && openItem.value ? [openItem.value.range] : [])
}

function setFilter(filter) {
  state.filter = filter
  // -> An open thread the new filter leaves out is closed, rather than left as the odd one shown
  if (openItem.value && !passesFilter(openItem.value)) {
    state.openId = null
  }
  paint()
  scheduleLayout()
}

/** Whether a range is inside the window, top and bottom. */
function inView(range) {
  const rect = range.getBoundingClientRect()
  return rect.top >= 0 && rect.bottom <= window.innerHeight
}

/**
 * A card clicked in the margin: open its thread, bring its passage on screen if it is not, and flash
 * it so the eye finds which words it is about. A card already open is left alone -- the click was
 * inside its thread.
 */
function openFromCard(item) {
  if (item.annotation.id === state.openId) {
    return
  }
  open(item)
  if (!inView(item.range)) {
    scrollRangeIntoView(item.range)
  }
  clearTimeout(flashTimer)
  paintHighlight(HIGHLIGHTS.flash, [item.range])
  flashTimer = setTimeout(() => paintHighlight(HIGHLIGHTS.flash, []), FLASH_MS)
}

function unpaint() {
  clearTimeout(flashTimer)
  for (const name of [HIGHLIGHTS.shown, HIGHLIGHTS.resolved, HIGHLIGHTS.focus, HIGHLIGHTS.flash]) {
    paintHighlight(name, [])
  }
}

/** The annotation at a point on screen. Where passages overlap, the shortest -- the one aimed at. */
function itemAt(x, y) {
  let found = null
  for (const item of state.items) {
    if (!item.range || !rangeContainsPoint(item.range, x, y)) {
      continue
    }
    if (!found || item.annotation.anchor.exact.length < found.annotation.anchor.exact.length) {
      found = item
    }
  }
  return found
}

function open(item) {
  state.openId = item.annotation.id
  paint()
  nextTick(placeCard)
  scheduleLayout()
}

/** Over to the sidebar: the thread open here closes, or it would float over the page as a popup. */
function viewComment(id) {
  close()
  emit('view-comment', id)
}

// -> The sidebar opened some other way (its button in the bar): the same
watch(
  () => props.margin,
  (margin) => {
    if (!margin) {
      close()
    }
  }
)

function close() {
  if (state.openId) {
    state.openId = null
    paint()
    scheduleLayout()
  }
}

function placeCard() {
  if (openItem.value?.range) {
    state.cardStyle = placeBeside(openItem.value.range, { height: cardEl.value?.offsetHeight })
  }
}

/**
 * A click on a passage opens its note, and a click anywhere else in the article closes it. Captured,
 * so that a passage inside a link opens its note rather than following the link -- the article's own
 * handler sees a click already taken. A click that ends a selection is the reader selecting text.
 */
function onArticleClick(ev) {
  if (!props.active || !props.interactive) {
    return
  }
  if (!(window.getSelection()?.isCollapsed ?? true)) {
    return
  }
  const item = itemAt(ev.clientX, ev.clientY)
  if (item) {
    ev.preventDefault()
    open(item)
  } else {
    close()
  }
}

/** Anywhere outside both the article and the note -- the column beside it, the header -- closes it. */
function onDocumentPointerDown(ev) {
  if (
    !state.openId ||
    cardEl.value?.contains(ev.target) ||
    railEl.value?.contains(ev.target) ||
    props.root?.contains(ev.target) ||
    // -> Outside the app is something the thread opened over it -- the emoji picker, a mention's
    //    completion, a confirmation -- all teleported to the body; using one is not leaving
    !document.getElementById('app')?.contains(ev.target)
  ) {
    return
  }
  close()
}

function onArticlePointerMove(ev) {
  if (hoverFrame || !props.active || !props.interactive) {
    return
  }
  const { clientX, clientY } = ev
  hoverFrame = requestAnimationFrame(() => {
    hoverFrame = 0
    // -> An attribute rather than a class: the article's classes are Vue's, and are rewritten whole
    //    whenever its binding changes. Styled in `_page-contents.scss`.
    props.root?.toggleAttribute('data-annotation-hover', Boolean(itemAt(clientX, clientY)))
  })
}

function onViewportChange() {
  if (state.openId) {
    placeCard()
  }
}

function onResize() {
  state.isWide = window.innerWidth >= MARGIN_MIN_WIDTH
  onViewportChange()
  scheduleLayout()
}

/** Bring an annotation into view with its note open. See `revealId`. */
function reveal(id) {
  const item = state.items.find((i) => i.annotation.id === id)
  if (item?.range) {
    open(item)
    scrollRangeIntoView(item.range)
    // -> The card is placed against where the passage was; it follows as the scroll moves it
  }
  emit('revealed')
}

// WATCHERS

watch(marginMode, scheduleLayout)

// -> Back on the article: what was resolved or deleted in the discussion is on screen at once
watch(
  () => props.active,
  (isActive) => {
    if (isActive) {
      load()
    } else {
      close()
      paint()
    }
  }
)

watch(
  () => props.interactive,
  (isInteractive) => {
    if (!isInteractive) {
      close()
    }
  }
)

// -> A save re-renders the page, and every range into the old render points at nothing
watch(
  () => [pageStore.render, props.contentRevision],
  () => locateAll(),
  { flush: 'post' }
)

watch(
  () => [props.revealId, state.loaded, props.active],
  () => {
    if (props.revealId && state.loaded && props.active) {
      reveal(props.revealId)
    }
  },
  // -> After the article is back on screen: a passage in a hidden column has no box to scroll to
  { immediate: true, flush: 'post' }
)

// MOUNTED

onMounted(() => {
  load()
  props.root?.addEventListener('click', onArticleClick, true)
  props.root?.addEventListener('pointermove', onArticlePointerMove)
  document.addEventListener('pointerdown', onDocumentPointerDown, true)
  document.addEventListener('scroll', onViewportChange, { capture: true, passive: true })
  window.addEventListener('resize', onResize)
  // -> An image loading, a tab opening: the passages move without the window changing size
  if (props.root && typeof ResizeObserver !== 'undefined') {
    rootObserver = new ResizeObserver(scheduleLayout)
    rootObserver.observe(props.root)
  }
})

onBeforeUnmount(() => {
  props.root?.removeEventListener('click', onArticleClick, true)
  props.root?.removeEventListener('pointermove', onArticlePointerMove)
  props.root?.removeAttribute('data-annotation-hover')
  document.removeEventListener('pointerdown', onDocumentPointerDown, true)
  document.removeEventListener('scroll', onViewportChange, { capture: true })
  window.removeEventListener('resize', onResize)
  rootObserver?.disconnect()
  cancelAnimationFrame(hoverFrame)
  unpaint()
})

// EXPOSED

/* -> For `pages/Index.vue`: loaded again after a comment is posted from the article, and whether the
      article has to keep a margin free for the cards */
defineExpose({ reload: load, marginMode })
</script>

<style lang="scss">
/*
  The margin, in the room `.has-annotation-rail` keeps free on the right of the article
  (`pages/Index.vue`). Cards are placed by `layoutRail`; the margin itself has no height of its own.
*/
.page-measure.has-annotation-rail {
  position: relative;
  padding-inline-end: 316px;
}

.page-annotations-rail {
  position: absolute;
  top: 0;
  right: 0;
  width: 300px;
}

.page-annotations-rail-card {
  position: absolute;
  left: 0;
  right: 0;
  padding: 12px 14px;
  border: 1px solid #dee2e6;
  border-radius: 8px;
  background-color: #fff;
  color: #212529;
  font-size: 14px;
  cursor: pointer;
  transition:
    top 0.2s var(--ease-standard),
    border-color 0.2s var(--ease-standard),
    box-shadow 0.2s var(--ease-standard);

  @at-root .body--dark & {
    border-color: rgba(255, 255, 255, 0.08);
    background-color: $dark-2;
    color: rgba(255, 255, 255, 0.87);
  }

  &:hover {
    border-color: #ced4da;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
  }

  /* -> The open thread in the highlight's own gold, which ties it to its passage, and lifted */
  &.is-focused {
    border-color: #8d7249;
    box-shadow:
      0 0 0 1px #8d7249,
      0 8px 24px rgba(0, 0, 0, 0.1);
    cursor: default;
    z-index: 1;
  }

  &.is-resolved:not(.is-focused) {
    opacity: 0.6;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
}

.page-annotations-rail-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding-top: 8px;
  color: #868e96;
  font-size: 12px;

  @at-root .body--dark & {
    color: rgba(255, 255, 255, 0.55);
  }

  span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
}

.page-annotations-rail-note {
  padding-top: 6px;
  line-height: 1.5;

  /* -> Two lines at rest, so threads close together stack tight; the whole note once open */
  :not(.is-focused) > & {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;

    /* -> One block per line: a paragraph break would otherwise end the clamp early */
    > * {
      display: inline;
      margin: 0;
    }
  }

  .is-focused & {
    max-height: 320px;
    overflow-y: auto;
  }
}

.page-annotations-rail-filter {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: 8px;
  background-color: #f1f3f5;

  @at-root .body--dark & {
    background-color: rgba(255, 255, 255, 0.06);
  }
}

.page-annotations-rail-filter-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #495057;
  font: inherit;
  font-size: 13px;
  cursor: pointer;

  @at-root .body--dark & {
    color: rgba(255, 255, 255, 0.7);
  }

  &:hover {
    color: #212529;

    @at-root .body--dark & {
      color: #fff;
    }
  }

  &.is-active {
    background-color: #fff;
    color: #212529;
    font-weight: 500;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);

    @at-root .body--dark & {
      background-color: $dark-2;
      color: #fff;
    }
  }

  &:focus-visible {
    outline: 2px solid #228be6;
    outline-offset: 1px;
  }
}

.page-annotations-rail-filter-count {
  color: #868e96;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.page-annotations-rail-empty {
  position: absolute;
  top: 44px;
  left: 0;
  right: 0;
  padding: 8px 2px;
  color: #868e96;
  font-size: 13px;
}

/* -> As the annotator's note card, of which this is the reading half */
.page-annotation-popup {
  position: fixed;
  z-index: 2001;
  /* -> A thread taller than the window scrolls inside the card rather than running off the bottom */
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 12px 14px;
  border: 1px solid #dee2e6;
  border-radius: 8px;
  background-color: #fff;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
  /* -> Stated: teleported to `<body>`, it would otherwise inherit the browser's black in either theme */
  color: #212529;
  font-size: 14px;

  @at-root .body--dark & {
    border-color: rgba(255, 255, 255, 0.1);
    background-color: $dark-2;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
    color: rgba(255, 255, 255, 0.87);
  }
}

.page-annotation-popup-state {
  display: flex;
  align-items: center;
  gap: 4px;
  padding-top: 6px;
  font-size: 12px;
  color: var(--q-positive);
}
</style>
