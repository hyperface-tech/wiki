<template>
  <!-- -> A link in the text to another comment, previewed as Confluence previews one -->
  <a
    v-for="link of links"
    :key="link.id"
    :href="link.href"
    class="page-comment-linkcard"
    @click="open(link, $event)">
    <template v-if="link.target">
      <span class="page-comment-linkcard-head">
        <w-icon name="tabler:message" size="13px" />
        <span class="font-medium">{{ link.target.authorName }}</span>
        <span class="text-grey-6">{{ relativeDate(link.target.createdAt) }}</span>
      </span>
      <span class="page-comment-linkcard-text">{{ snippetOf(link.target) }}</span>
    </template>
    <template v-else-if="remote[link.id]">
      <span class="page-comment-linkcard-head">
        <w-icon name="tabler:message" size="13px" />
        <span class="font-medium">{{ remote[link.id].authorName }}</span>
        <span class="text-grey-6">{{ relativeDate(remote[link.id].createdAt) }}</span>
      </span>
      <span v-if="remote[link.id].excerpt" class="page-comment-linkcard-text">{{
        snippetOf({ content: remote[link.id].excerpt })
      }}</span>
      <span class="page-comment-linkcard-page">
        <w-icon name="tabler:file-description" size="12px" />
        <span class="truncate">{{ remote[link.id].pageTitle }}</span>
      </span>
    </template>
    <span v-else class="page-comment-linkcard-head">
      <w-icon name="tabler:message" size="13px" />
      <span v-if="link.gone" class="text-grey-6">{{ t('common.comments.linkedUnavailable') }}</span>
      <span v-else>{{ t('common.comments.linkedCommentOn', { path: link.path }) }}</span>
    </span>
  </a>
</template>

<script setup>
import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { relativeDate } from '@/helpers/datetime'
import { fetchCommentPreview, hasLiveComments, liveComment } from '@/helpers/commentThreads'
import { useSiteStore } from '@/stores/site'

/**
 * A card under a message for each link in it to another comment: who said what. A comment on this page
 * is read from the comments the Talk sidebar and the margin hold (`liveComment`), so it follows an
 * edit or a deletion at once; one on another page is fetched (`fetchCommentPreview`). Used by the
 * sidebar's messages and the margin's alike.
 */
const props = defineProps({
  content: { type: String, default: '' },
  /** The message's own id: a link to itself is not previewed. */
  selfId: { type: String, default: '' }
})

const { t } = useI18n()

const siteStore = useSiteStore()

/** Previews of the linked comments on other pages, by id, once they arrive. */
const remote = reactive({})

const LINK =
  /(https?:\/\/[^\s)<>\]]*?)?#comment-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi

const links = computed(() => {
  const found = new Map()
  for (const [, url, id] of (props.content ?? '').matchAll(LINK)) {
    if (id === props.selfId || found.has(id)) {
      continue
    }
    const where = url ? new URL(url, window.location.href) : window.location
    const here = where.pathname === window.location.pathname && hasLiveComments()
    const target = here ? liveComment(id) : null
    found.set(id, {
      id,
      href: `${where.pathname}#comment-${id}`,
      path: where.pathname,
      here,
      target,
      // -> On this page and not among its comments: deleted since it was linked to
      gone: here && !target
    })
  }
  return [...found.values()]
})

watch(
  links,
  (list) => {
    for (const link of list) {
      if (!link.here && !(link.id in remote)) {
        remote[link.id] = null
        fetchCommentPreview(siteStore.id, link.id).then((preview) => {
          remote[link.id] = preview
        })
      }
    }
  },
  { immediate: true }
)

function snippetOf(comment) {
  const text = (comment.content || comment.annotations?.[0]?.anchor?.exact || '')
    .replace(/[`*_~>#[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > 160 ? `${text.slice(0, 160)}…` : text
}

/** On this page, by the hash, which opens the sidebar and lands on it; elsewhere, a normal link. */
function open(link, ev) {
  if (link.path === window.location.pathname) {
    ev.preventDefault()
    const hash = `#comment-${link.id}`
    // -> Already there: the hash will not change, so say it did, and it is found and flashed again
    if (window.location.hash === hash) {
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    } else {
      window.location.hash = hash
    }
  }
}
</script>

<style lang="scss">
.page-comment-linkcard {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 6px;
  padding: 6px 10px;
  border: 1px solid #e9ecef;
  border-left: 3px solid $primary;
  border-radius: 6px;
  background-color: #f8f9fa;
  color: inherit;
  font-size: 12.5px;
  text-decoration: none;

  &:hover {
    background-color: #f1f3f5;
  }

  @at-root .body--dark & {
    border-color: rgba(255, 255, 255, 0.1);
    border-left-color: $primary;
    background-color: rgba(255, 255, 255, 0.04);
  }
}

.page-comment-linkcard-head {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #495057;
}

.page-comment-linkcard-page {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  color: #868e96;
  font-size: 11.5px;
}

.page-comment-linkcard-text {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  color: #495057;
}
</style>
