<template>
  <div class="page-byline">
    <router-link
      v-if="meta && pageStore.authorId"
      class="page-byline-author"
      :to="`/_user/${pageStore.authorId}`">
      <w-avatar size="24px" :color="avatarColorFor(pageStore.authorId)" text-color="white">
        <img v-if="pageStore.authorHasAvatar" :src="`/_user/${pageStore.authorId}/avatar`" alt="" />
        <span v-else>{{ initial }}</span>
      </w-avatar>
      <span>{{ t('common.page.bylineBy', { name: pageStore.authorName }) }}</span>
    </router-link>
    <span v-if="meta && pageStore.updatedAt" class="page-byline-item">
      {{ t('common.page.bylineUpdated', { when: relativeDate(pageStore.updatedAt) }) }}
      <!-- -> The exact moment, which "yesterday" only points at -->
      <w-tooltip>{{ userStore.formatDateTime(t, pageStore.updatedAt) }}</w-tooltip>
    </span>
    <span v-if="meta && minutes > 0" class="page-byline-item">
      <w-icon name="la:clock" size="14px" />
      {{ t('common.page.readingTime', { count: minutes }) }}
    </span>
    <page-status />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { avatarColorFor } from '@/helpers/avatarColors'
import { relativeDate } from '@/helpers/datetime'

import { usePageStore } from '@/stores/page'
import { useUserStore } from '@/stores/user'

import PageStatus from '@/components/PageStatus.vue'

/**
 * Who last wrote the page, when, and how long it takes to read, under the title as
 * documentation tools have it. Reading time counts the words of the rendered article at an average 220 a minute.
 */

/** Whether the author, the date and the reading time show before the status: the page's own switch. */
defineProps({
  meta: { type: Boolean, default: true }
})

const pageStore = usePageStore()
const userStore = useUserStore()
const { t } = useI18n()

const initial = computed(() => (pageStore.authorName || '?').trim().charAt(0).toUpperCase())

const minutes = computed(() => {
  const text = (pageStore.render || '').replace(/<[^>]+>/g, ' ')
  const words = text.split(/\s+/).filter(Boolean).length
  return words > 0 ? Math.max(1, Math.round(words / 220)) : 0
})
</script>

<style lang="scss">
.page-byline {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 16px;
  margin-bottom: 24px;
  color: #868e96;
  font-size: 14px;

  @at-root .body--dark & {
    color: rgba(255, 255, 255, 0.6);
  }
}

.page-byline-author {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: #495057;
  font-weight: 500;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }

  @at-root .body--dark & {
    color: rgba(255, 255, 255, 0.8);
  }
}

/* -> A dot before each later item, as the parts of a byline are separated */
.page-byline-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;

  &::before {
    content: '•';
    margin-inline-end: 12px;
    opacity: 0.6;
  }
}
</style>
