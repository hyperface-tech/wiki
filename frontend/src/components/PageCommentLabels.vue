<template>
  <div class="page-comment-labels" v-if="showChips || showButton">
    <span
      v-for="key of showChips ? labels : []"
      :key="key"
      class="page-comment-label"
      :style="{ '--label-color': labelColor(key) }">
      {{ t(`common.comments.label.${key}`) }}
    </span>
    <w-btn
      v-if="showButton"
      flat
      round
      dense
      size="sm"
      color="grey"
      icon="la:tag"
      :loading="state.busy"
      :aria-label="t(`common.comments.editLabels`)"
      @click.stop>
      <w-tooltip>{{ t('common.comments.editLabels') }}</w-tooltip>
      <w-menu anchor="bottom left" self="top left">
        <w-list dense padding style="min-width: 160px">
          <w-item
            v-for="label of COMMENT_LABELS"
            :key="label.key"
            clickable
            @click="toggle(label.key)">
            <w-item-section avatar>
              <w-icon
                :name="labels.includes(label.key) ? `la:check-square` : `la:square`"
                :style="{ color: label.color }" />
            </w-item-section>
            <w-item-section>{{ t(`common.comments.label.${label.key}`) }}</w-item-section>
          </w-item>
        </w-list>
      </w-menu>
    </w-btn>
  </div>
</template>

<script setup>
import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { notify } from '@/composables/notify'

import { useSiteStore } from '@/stores/site'

import { apiErrorMessage } from '@/helpers/apiError'
import { COMMENT_LABELS, labelColor, savedLabels as saved } from '@/helpers/commentThreads'

/**
 * What a thread is labelled as being about, as coloured chips, and the menu that changes it for whoever
 * may (`canEdit`: the thread's author, `review:pages` or `manage:comments` -- as for resolving). Only a
 * comment that starts a thread has labels. Holds its own copy, as `PageCommentReactions.vue` does.
 */
const props = defineProps({
  /** The comment that starts the thread: its `id` and its `labels`. */
  comment: {
    type: Object,
    required: true
  },
  canEdit: {
    type: Boolean,
    default: false
  },
  /**
   * What to draw: `all`, only the `chips`, or only the tag `button` -- which sits beside the reaction
   * button under a comment, while the chips stay over its text. Each copy shows what the other
   * changes, since a change is written back onto the comment they share.
   */
  part: {
    type: String,
    default: 'all'
  }
})

const showChips = computed(() => props.part !== 'button' && labels.value.length > 0)
const showButton = computed(() => props.part !== 'chips' && props.canEdit)

const emit = defineEmits(['update'])

const siteStore = useSiteStore()

const { t } = useI18n()

const state = reactive({ busy: false })

const labels = computed(() => saved[props.comment.id] ?? props.comment.labels ?? [])

// -> A new list from the parent is newer than what was saved here
watch(
  () => props.comment.labels,
  () => delete saved[props.comment.id]
)

async function toggle(key) {
  if (state.busy) {
    return
  }
  const next = labels.value.includes(key)
    ? labels.value.filter((label) => label !== key)
    : [...labels.value, key]
  state.busy = true
  try {
    saved[props.comment.id] = await API_CLIENT.put(
      `sites/${siteStore.id}/comments/${props.comment.id}/labels`,
      {
        json: { labels: next }
      }
    ).json()
    emit('update', saved[props.comment.id])
  } catch (err) {
    notify({
      type: 'negative',
      message: t('common.comments.labelsFailed'),
      caption: apiErrorMessage(err)
    })
  }
  state.busy = false
}
</script>

<style lang="scss">
.page-comment-labels {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

/* -> A dot in the label's colour on a faint wash of it: readable at a glance without shouting */
.page-comment-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 9px;
  border: 1px solid color-mix(in srgb, var(--label-color) 22%, transparent);
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--label-color) 9%, transparent);
  color: color-mix(in srgb, var(--label-color) 80%, #000);
  font-size: 12px;
  font-weight: 500;

  &::before {
    content: '';
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background-color: var(--label-color);
  }

  @at-root .body--dark & {
    color: color-mix(in srgb, var(--label-color) 65%, #fff);
  }
}
</style>
