<template>
  <teleport to="body">
    <transition name="comment-link-hover">
      <div
        v-if="state.shown"
        class="comment-link-hover"
        :style="{ top: `${state.top}px`, left: `${state.left}px` }"
        role="tooltip"
        @mouseenter="cancelHide"
        @mouseleave="scheduleHide">
        <template v-if="preview">
          <div class="comment-link-hover-head">
            <w-icon name="tabler:message" size="13px" />
            <span class="font-medium">{{ preview.authorName }}</span>
            <span class="text-grey-6">{{ relativeDate(preview.createdAt) }}</span>
          </div>
          <div v-if="excerpt" class="comment-link-hover-text">{{ excerpt }}</div>
          <div class="comment-link-hover-page">
            <w-icon name="tabler:file-description" size="12px" />
            <span class="truncate">{{ preview.pageTitle }}</span>
          </div>
        </template>
        <div v-else class="comment-link-hover-head text-grey-6">
          <w-icon name="tabler:message" size="13px" />
          <span>{{
            state.loading ? t('common.loading') : t('common.comments.linkedUnavailable')
          }}</span>
        </div>
      </div>
    </transition>
  </teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive } from 'vue'
import { useI18n } from 'vue-i18n'

import { fetchCommentPreview, hasLiveComments, liveComment } from '@/helpers/commentThreads'
import { relativeDate } from '@/helpers/datetime'
import { usePageStore } from '@/stores/page'
import { useSiteStore } from '@/stores/site'

/**
 * A preview of the comment a link in a message points to, shown while the pointer rests on the link:
 * the links `renderers/comment.js` marks `comment-link`, wherever a message is drawn. One for the
 * whole page view, listening on the document, rather than one per message.
 *
 * A comment on this page is read from the comments the Talk sidebar and the margin hold, so an edit
 * or a deletion shows at once -- even while the card is open. One on another page is fetched.
 */
const { t } = useI18n()

const pageStore = usePageStore()
const siteStore = useSiteStore()

const SHOW_DELAY = 300
const HIDE_DELAY = 200

const state = reactive({
  shown: false,
  loading: false,
  /** The comment the card is about, and whether it is on this page. */
  id: null,
  here: false,
  /** What was fetched, for a comment on another page. */
  fetched: null,
  top: 0,
  left: 0
})

let showTimer = 0
let hideTimer = 0
let current = null

/** The card's content: live for a comment on this page, as fetched for one elsewhere. */
const preview = computed(() => {
  if (!state.here) {
    return state.fetched
  }
  const comment = liveComment(state.id)
  return comment
    ? {
        authorName: comment.authorName,
        createdAt: comment.createdAt,
        excerpt: (comment.content || comment.annotations?.[0]?.note || '').replace(/\s+/g, ' '),
        pageTitle: pageStore.title
      }
    : null
})

const excerpt = computed(() => {
  const text = (preview.value?.excerpt ?? '').replace(/[`*_~>#[\]]/g, '').trim()
  return text.length > 200 ? `${text.slice(0, 200)}…` : text
})

function place(anchor) {
  const rect = anchor.getBoundingClientRect()
  const width = 300
  state.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
  state.top = rect.bottom + 6 + 110 > window.innerHeight ? rect.top - 6 - 110 : rect.bottom + 6
}

async function show(anchor) {
  const id = anchor.dataset.commentId
  current = anchor
  place(anchor)
  state.id = id
  state.here =
    new URL(anchor.href, window.location.href).pathname === window.location.pathname &&
    hasLiveComments()
  state.fetched = null
  state.loading = !state.here
  state.shown = true
  if (state.here) {
    return
  }
  const fetched = await fetchCommentPreview(siteStore.id, id)
  if (current === anchor) {
    state.fetched = fetched
    state.loading = false
  }
}

function cancelHide() {
  clearTimeout(hideTimer)
}

function scheduleHide() {
  clearTimeout(showTimer)
  hideTimer = setTimeout(() => {
    state.shown = false
    current = null
  }, HIDE_DELAY)
}

function onOver(ev) {
  // -> The message was drawn again (edited, reloaded): the link the card was opened on is gone
  if (current && !current.isConnected) {
    scheduleHide()
  }
  const anchor = ev.target.closest?.('a.comment-link[data-comment-id]')
  if (!anchor || anchor === current) {
    if (anchor) {
      cancelHide()
    }
    return
  }
  cancelHide()
  clearTimeout(showTimer)
  showTimer = setTimeout(() => show(anchor), SHOW_DELAY)
}

/**
 * A link to a comment on this page goes to it here, by the hash, as its card under the message does,
 * rather than opening the page again in another tab.
 */
function onClick(ev) {
  const anchor = ev.target.closest?.('a.comment-link[data-comment-id]')
  if (!anchor || ev.metaKey || ev.ctrlKey || ev.shiftKey) {
    return
  }
  const url = new URL(anchor.href, window.location.href)
  if (url.pathname !== window.location.pathname) {
    return
  }
  ev.preventDefault()
  state.shown = false
  if (window.location.hash === url.hash) {
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  } else {
    window.location.hash = url.hash
  }
}

function onOut(ev) {
  if (ev.target.closest?.('a.comment-link[data-comment-id]')) {
    scheduleHide()
  }
}

onMounted(() => {
  document.addEventListener('mouseover', onOver)
  document.addEventListener('mouseout', onOut)
  document.addEventListener('click', onClick)
})

onBeforeUnmount(() => {
  document.removeEventListener('mouseover', onOver)
  document.removeEventListener('mouseout', onOut)
  document.removeEventListener('click', onClick)
  clearTimeout(showTimer)
  clearTimeout(hideTimer)
})
</script>

<style lang="scss">
.comment-link-hover {
  position: fixed;
  z-index: 7000;
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 300px;
  padding: 10px 12px;
  border: 1px solid #dee2e6;
  border-left: 3px solid $primary;
  border-radius: 8px;
  background: #fff;
  box-shadow:
    0 10px 15px -5px rgba(0, 0, 0, 0.08),
    0 4px 6px -2px rgba(0, 0, 0, 0.05);
  color: #212529;
  font-size: 12.5px;

  @at-root .body--dark & {
    border-color: #373a40;
    border-left-color: $primary;
    background: #25262b;
    color: #c1c2c5;
  }
}

.comment-link-hover-head {
  display: flex;
  align-items: center;
  gap: 6px;
}

.comment-link-hover-text {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.comment-link-hover-page {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  color: #868e96;
  font-size: 11.5px;
}

.comment-link-hover-enter-active,
.comment-link-hover-leave-active {
  transition: opacity 0.12s;
}

.comment-link-hover-enter-from,
.comment-link-hover-leave-to {
  opacity: 0;
}

// -> A pasted link shortened to a word inside a sentence: marked as a link to a message
.page-comment-body a.comment-link.is-short {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0 6px;
  border-radius: 4px;
  background-color: rgba($primary, 0.08);
  text-decoration: none;

  &::before {
    content: '💬';
    font-size: 0.85em;
  }
}
</style>
