<template>
  <div class="page-comment-reactions" v-if="state.reactions.length > 0 || canReact">
    <button
      v-for="reaction of state.reactions"
      :key="reaction.emoji"
      type="button"
      class="page-comment-reaction"
      :class="{ 'is-mine': isMine(reaction) }"
      :disabled="!canReact || state.busy"
      :aria-pressed="String(isMine(reaction))"
      @click.stop="toggle(reaction.emoji)">
      <span class="page-comment-reaction-emoji">{{ reaction.emoji }}</span>
      <span class="page-comment-reaction-count">{{ reaction.users.length }}</span>
      <w-tooltip>{{ reaction.users.map((u) => u.name).join(', ') }}</w-tooltip>
    </button>
    <w-btn
      v-if="canReact"
      class="page-comment-reaction-add"
      flat
      round
      dense
      size="sm"
      color="grey"
      icon="la:smile"
      :aria-label="t(`common.comments.addReaction`)"
      @click.stop>
      <w-tooltip>{{ t('common.comments.addReaction') }}</w-tooltip>
      <w-menu auto-close anchor="top left" self="bottom left">
        <div class="page-comment-reaction-picker">
          <button
            v-for="emoji of COMMENT_REACTIONS"
            :key="emoji"
            type="button"
            :class="{ 'is-mine': isMine(findReaction(emoji)) }"
            @click="toggle(emoji)">
            {{ emoji }}
          </button>
        </div>
      </w-menu>
    </w-btn>
    <!-- -> Whatever else belongs beside the add button, such as the tag button of a thread's labels -->
    <slot />
  </div>
</template>

<script setup>
import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { notify } from '@/composables/notify'

import { useSiteStore } from '@/stores/site'
import { useUserStore } from '@/stores/user'

import { apiErrorMessage } from '@/helpers/apiError'
import { COMMENT_REACTIONS } from '@/helpers/commentThreads'

/**
 * The emoji under a comment, with how many chose each, and the way to add one's own or take it back.
 * Shared by the Talk view and the margin beside the article. Holds its own copy of the reactions, so
 * that a toggle shows at once without the whole discussion being loaded again; a new copy from the
 * parent replaces it.
 */
const props = defineProps({
  /** The comment: its `id` and its `reactions`. */
  comment: {
    type: Object,
    required: true
  },
  /** Where to put a reaction, for what is not a comment: a page's own reactions. */
  url: {
    type: String,
    default: ''
  },
  /** Whether the reader may react, when the comment rules are not the ones that decide. */
  allow: {
    type: Boolean,
    default: null
  }
})

const siteStore = useSiteStore()
const userStore = useUserStore()

const { t } = useI18n()

const state = reactive({
  reactions: props.comment.reactions ?? [],
  busy: false
})

watch(
  () => props.comment.reactions,
  (reactions) => {
    state.reactions = reactions ?? []
  }
)

/** As the server decides it: an account, allowed to comment on this page. */
const canReact = computed(
  () =>
    !props.comment.isDeleted &&
    (props.allow ?? true) &&
    userStore.authenticated &&
    (props.allow === true || userStore.pagePermissions.includes('write:comments'))
)

function findReaction(emoji) {
  return state.reactions.find((r) => r.emoji === emoji)
}

function isMine(reaction) {
  return Boolean(reaction?.users.some((u) => u.id === userStore.id))
}

async function toggle(emoji) {
  if (!canReact.value || state.busy) {
    return
  }
  state.busy = true
  try {
    state.reactions = await API_CLIENT.put(
      props.url || `sites/${siteStore.id}/comments/${props.comment.id}/reactions`,
      { json: { emoji, active: !isMine(findReaction(emoji)) } }
    ).json()
  } catch (err) {
    notify({
      type: 'negative',
      message: t('common.comments.reactionFailed'),
      caption: apiErrorMessage(err)
    })
  }
  state.busy = false
}
</script>

<style lang="scss">
.page-comment-reactions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding-top: 8px;
}

.page-comment-reaction {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 9px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 999px;
  background-color: rgba(15, 23, 42, 0.03);
  color: inherit;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition:
    background-color 0.15s var(--ease-standard),
    border-color 0.15s var(--ease-standard);

  @at-root .body--dark & {
    border-color: rgba(255, 255, 255, 0.14);
    background-color: rgba(255, 255, 255, 0.04);
  }

  &:not(:disabled):hover {
    border-color: rgba(15, 23, 42, 0.2);
    background-color: rgba(15, 23, 42, 0.06);
  }

  &:not(:disabled):active {
    background-color: rgba(15, 23, 42, 0.1);
    transform: scale(0.96);
  }

  @at-root .body--dark &:not(:disabled):hover {
    border-color: rgba(255, 255, 255, 0.3);
    background-color: rgba(255, 255, 255, 0.1);
  }

  @at-root .body--dark &:not(:disabled):active {
    background-color: rgba(255, 255, 255, 0.16);
  }

  &:disabled {
    cursor: default;
  }

  &.is-mine {
    border-color: color-mix(in srgb, var(--q-primary) 50%, transparent);
    background-color: color-mix(in srgb, var(--q-primary) 10%, transparent);
    color: var(--q-primary);
    font-weight: 600;
  }
}

.page-comment-reaction-emoji {
  font-size: 14px;
  line-height: 1;
}

.page-comment-reaction-picker {
  display: grid;
  grid-template-columns: repeat(8, 34px);
  gap: 2px;
  padding: 6px;

  button {
    width: 34px;
    height: 34px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    font-size: 18px;
    cursor: pointer;
    transition: transform 0.1s var(--ease-standard);

    &:hover {
      background-color: rgba(127, 127, 127, 0.15);
      transform: scale(1.15);
    }

    &.is-mine {
      background-color: color-mix(in srgb, var(--q-primary) 18%, transparent);
    }
  }
}
</style>
