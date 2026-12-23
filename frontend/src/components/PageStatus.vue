<template>
  <span v-if="!canChange" class="page-status" :class="`is-${status.value}`">
    <w-icon :name="status.icon" size="14px" />
    <span>{{ t(status.label) }}</span>
    <w-tooltip v-if="detail">{{ detail }}</w-tooltip>
  </span>
  <button
    v-else
    type="button"
    class="page-status is-button"
    :class="`is-${status.value}`"
    :aria-label="t('common.status.change')">
    <w-icon :name="status.icon" size="14px" />
    <span>{{ t(status.label) }}</span>
    <w-icon name="tabler:chevron-down" size="12px" />
    <w-tooltip v-if="detail">{{ detail }}</w-tooltip>
    <w-menu class="sidebar-menu" anchor="bottom left" self="top left" auto-close>
      <w-list padding style="min-width: 200px">
        <w-item
          v-for="option of options"
          :key="option.value"
          clickable
          :disable="option.disabled"
          @click="choose(option.value)">
          <w-item-section avatar>
            <span class="page-status-swatch" :class="`is-${option.value}`">
              <w-icon :name="option.icon" size="14px" />
            </span>
          </w-item-section>
          <w-item-section>
            {{ t(option.label) }}
            <w-item-label v-if="option.disabled" caption>{{
              t('common.status.needsReview')
            }}</w-item-label>
          </w-item-section>
          <w-item-section v-if="option.value === pageStore.status" side>
            <w-icon name="tabler:check" size="16px" />
          </w-item-section>
        </w-item>
      </w-list>
    </w-menu>
  </button>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { notify } from '@/composables/notify'
import { apiErrorMessage } from '@/helpers/apiError'
import { relativeDate } from '@/helpers/datetime'
import { PAGE_STATUSES, pageStatusOf } from '@/helpers/pageStatus'

import { usePageStore } from '@/stores/page'
import { useUserStore } from '@/stores/user'

/**
 * The page's status as a lozenge. For a reader with `write:pages` on the page it is a button opening
 * the three to choose from; marking a page verified is `review:pages`, so for a writer who lacks it
 * that row is offered but disabled, with the reason beneath.
 */
const pageStore = usePageStore()
const userStore = useUserStore()
const { t } = useI18n()

const status = computed(() => pageStatusOf(pageStore.status))

const canChange = computed(() => userStore.authenticated && userStore.can('write:pages'))

const options = computed(() =>
  PAGE_STATUSES.map((option) => ({
    ...option,
    disabled: option.value === 'verified' && !userStore.can('review:pages')
  }))
)

/** Who set it and when, once somebody has. */
const detail = computed(() => {
  if (!pageStore.statusUpdatedAt) {
    return ''
  }
  return pageStore.statusUpdatedByName
    ? t('common.status.setBy', {
        name: pageStore.statusUpdatedByName,
        when: relativeDate(pageStore.statusUpdatedAt)
      })
    : relativeDate(pageStore.statusUpdatedAt)
})

async function choose(value) {
  if (value === pageStore.status) {
    return
  }
  try {
    await pageStore.pageSetStatus(value)
  } catch (err) {
    notify({ type: 'negative', message: t('common.status.failed'), caption: apiErrorMessage(err) })
  }
}
</script>

<style lang="scss">
/* -> Confluence's bold lozenges: a solid fill, with white ink except on the amber one */
.page-status,
.page-status-swatch {
  --status-bg: #626f86;
  --status-ink: #fff;

  &.is-readyForReview {
    --status-bg: #f5cd47;
    --status-ink: #172b4d;
  }

  &.is-verified {
    --status-bg: #1f845a;
    --status-ink: #fff;
  }

  @at-root .body--dark & {
    --status-bg: #7d8795;
    --status-ink: #fff;

    &.is-readyForReview {
      --status-bg: #e2b203;
      --status-ink: #1d2125;
    }

    &.is-verified {
      --status-bg: #2b9a66;
      --status-ink: #fff;
    }
  }
}

.page-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px 0 6px;
  border: 0;
  border-radius: 4px;
  background: var(--status-bg);
  color: var(--status-ink);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  white-space: nowrap;

  &.is-button {
    cursor: pointer;

    &:hover {
      filter: brightness(0.96);
    }
  }
}

.page-status-swatch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: var(--status-bg);
  color: var(--status-ink);
}
</style>
