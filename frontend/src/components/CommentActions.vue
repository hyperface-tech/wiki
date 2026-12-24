<template>
  <span class="page-comment-tools">
    <slot />
    <!-- -> Turns into a tick for a moment once the link is on the clipboard -->
    <w-btn
      class="page-comment-tool"
      :class="{ 'is-copied': copied }"
      flat
      round
      dense
      size="13px"
      :icon="copied ? `tabler:check` : `tabler:link`"
      :aria-label="copied ? t(`common.comments.linkCopied`) : t(`common.comments.copyLink`)"
      @click="copyLink">
      <w-tooltip>{{
        copied ? t('common.comments.linkCopied') : t('common.comments.copyLink')
      }}</w-tooltip>
    </w-btn>
    <w-btn
      class="page-comment-tool"
      flat
      round
      dense
      size="13px"
      icon="tabler:dots"
      :aria-label="t(`common.page.moreActions`)">
      <w-menu
        class="page-bar-menu page-comment-menu"
        anchor="bottom right"
        self="top right"
        auto-close>
        <w-list padding style="min-width: 220px">
          <w-item v-if="canReply" clickable @click="$emit(`reply`)">
            <w-item-section avatar><w-icon name="tabler:arrow-back-up" size="sm" /></w-item-section>
            <w-item-section>{{ t('common.comments.reply') }}</w-item-section>
          </w-item>
          <w-item v-if="canEdit" clickable @click="$emit(`edit`)">
            <w-item-section avatar><w-icon name="tabler:pencil" size="sm" /></w-item-section>
            <w-item-section>{{ t('common.actions.edit') }}</w-item-section>
          </w-item>
          <w-item clickable @click="copyLink">
            <w-item-section avatar><w-icon name="tabler:link" size="sm" /></w-item-section>
            <w-item-section>{{ t('common.comments.copyLinkRow') }}</w-item-section>
          </w-item>
          <w-item v-if="content" clickable @click="copyText">
            <w-item-section avatar><w-icon name="tabler:copy" size="sm" /></w-item-section>
            <w-item-section>{{ t('common.comments.copyText') }}</w-item-section>
          </w-item>
          <!-- -> More of the message's own actions, before Delete and after it -->
          <slot name="menu" />
          <w-separator v-if="canEdit" class="my-1" />
          <w-item v-if="canEdit" class="text-negative" clickable @click="$emit(`delete`)">
            <w-item-section avatar><w-icon name="tabler:trash" size="sm" /></w-item-section>
            <w-item-section>{{ t('common.actions.delete') }}</w-item-section>
          </w-item>
          <slot name="menu-end" />
        </w-list>
      </w-menu>
    </w-btn>
  </span>
</template>

<script setup>
import { onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { notify } from '@/composables/notify'
import { copyToClipboard } from '@/helpers/clipboard'

/**
 * A message's own controls in the margin's thread, as the sidebar's message has them
 * (`PageComment.vue`): copy its link, and a menu with the rest. Whatever comes before them, such as
 * resolve, goes in the slot.
 */
const props = defineProps({
  commentId: { type: String, required: true },
  canReply: { type: Boolean, default: false },
  canEdit: { type: Boolean, default: false },
  /** The message's Markdown, for the menu's copy row. */
  content: { type: String, default: '' }
})

defineEmits(['reply', 'edit', 'delete'])

const { t } = useI18n()

const copied = ref(false)
let timer = 0

async function copyLink() {
  const { origin, pathname } = window.location
  try {
    await copyToClipboard(`${origin}${pathname}#comment-${props.commentId}`)
    copied.value = true
    clearTimeout(timer)
    timer = setTimeout(() => {
      copied.value = false
    }, 1500)
  } catch (err) {
    notify({ type: 'negative', message: err.message })
  }
}

async function copyText() {
  try {
    await copyToClipboard(props.content)
    notify({ type: 'positive', message: t('common.comments.textCopied') })
  } catch (err) {
    notify({ type: 'negative', message: err.message })
  }
}

onBeforeUnmount(() => clearTimeout(timer))
</script>
