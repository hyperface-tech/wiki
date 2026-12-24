<template>
  <div class="page-annotation-thread" @click.stop>
    <!-- -> The annotation: who made it and what they said about the passage -->
    <div class="page-annotation-thread-msg">
      <div class="flex items-center gap-2">
        <w-avatar size="24px" :color="avatarColorFor(item.comment.authorId)" text-color="white">
          <img
            v-if="item.comment.authorHasAvatar"
            :src="`/_user/${item.comment.authorId}/avatar`"
            alt="" />
          <span v-else>{{ initialOf(item.comment.authorName) }}</span>
        </w-avatar>
        <div class="min-w-0 flex-1">
          <div class="text-body2 font-medium wrap-anywhere">{{ item.comment.authorName }}</div>
          <div class="text-caption text-grey-6">{{ relativeDate(item.comment.createdAt) }}</div>
        </div>
        <comment-actions
          v-if="state.editing !== item.annotation.id && state.editing !== item.comment.id"
          :comment-id="item.comment.id"
          :content="item.comment.content"
          :can-reply="canWrite"
          :can-edit="mayModify(item.comment)"
          @reply="replyTo(item.comment)"
          @edit="startEdit(item.comment.id, item.comment.content)"
          @delete="deleteReply(item.comment)">
          <template #menu>
            <w-item
              v-if="mayModify(item.comment)"
              clickable
              @click="startEdit(item.annotation.id, item.annotation.note)">
              <w-item-section avatar><w-icon name="tabler:note" size="sm" /></w-item-section>
              <w-item-section>{{ t('common.comments.annotationEditNote') }}</w-item-section>
            </w-item>
            <w-item v-if="mayResolve" class="text-negative" clickable @click="deleteAnnotation">
              <w-item-section avatar>
                <w-icon name="tabler:highlight-off" size="sm" />
              </w-item-section>
              <w-item-section>{{ t('common.comments.annotationRemove') }}</w-item-section>
            </w-item>
          </template>
          <template #menu-end>
            <w-item v-if="canModerate" class="text-negative" clickable @click="deleteThread">
              <w-item-section avatar><w-icon name="tabler:trash-x" size="sm" /></w-item-section>
              <w-item-section>{{ t('common.comments.deleteThread') }}</w-item-section>
            </w-item>
          </template>
          <w-btn
            v-if="mayResolve"
            class="page-comment-tool page-comment-resolve"
            :class="{ 'is-resolved': isResolved }"
            flat
            round
            dense
            size="13px"
            :icon="isResolved ? `tabler:circle-check-filled` : `tabler:circle-check`"
            :loading="state.busy"
            :aria-label="
              isResolved
                ? t(`common.comments.annotationReopen`)
                : t(`common.comments.annotationResolve`)
            "
            @click="toggleResolved">
            <w-tooltip>{{
              isResolved
                ? t('common.comments.annotationReopen')
                : t('common.comments.annotationResolve')
            }}</w-tooltip>
          </w-btn>
        </comment-actions>
      </div>
      <page-comment-labels class="pt-1 ps-8" part="chips" :comment="item.comment" />
      <page-comment-editor
        v-if="state.editing === item.annotation.id"
        class="pt-2"
        compact
        v-model="state.draft"
        cancelable
        :rows="2"
        :busy="state.busy"
        :submit-label="t(`common.actions.save`)"
        @submit="saveAnnotation"
        @cancel="state.editing = null" />
      <page-comment-editor
        v-else-if="state.editing === item.comment.id"
        class="pt-2"
        compact
        v-model="state.draft"
        cancelable
        :rows="2"
        :busy="state.busy"
        :submit-label="t(`common.actions.save`)"
        @submit="saveReply(item.comment)"
        @cancel="state.editing = null" />
      <template v-else>
        <div
          class="page-comment-body pt-1"
          :class="{ 'is-resolved': isResolved }"
          v-html="renderComment(item.annotation.note, mentions)" />
        <div
          v-if="item.comment.content"
          class="page-comment-body pt-1"
          v-html="
            renderComment(item.comment.content, mentions, {
              cardLinks: true,
              selfId: item.comment.id,
              linkLabel: t('common.comments.linkedComment')
            })
          " />
        <comment-link-previews :content="item.comment.content" :self-id="item.comment.id" />
      </template>
      <page-comment-reactions :comment="item.comment">
        <page-comment-labels
          part="button"
          :comment="item.comment"
          :can-edit="mayResolve"
          @update="emit(`changed`)" />
      </page-comment-reactions>
    </div>
    <!-- -> The replies, oldest first, each with its own reactions; a long run opens on its latest -->
    <button
      v-if="hiddenReplyCount > 0"
      type="button"
      class="page-annotation-thread-earlier"
      @click="state.expanded = true">
      {{ t('common.comments.showEarlierReplies', hiddenReplyCount, { count: hiddenReplyCount }) }}
    </button>
    <div v-for="reply of shownReplies" :key="reply.id" class="page-annotation-thread-msg is-reply">
      <template v-if="reply.isDeleted">
        <div class="text-caption text-grey-6">{{ t('common.comments.deleted') }}</div>
      </template>
      <template v-else>
        <div class="flex items-center gap-2">
          <w-avatar size="20px" :color="avatarColorFor(reply.authorId)" text-color="white">
            <img v-if="reply.authorHasAvatar" :src="`/_user/${reply.authorId}/avatar`" alt="" />
            <span v-else>{{ initialOf(reply.authorName) }}</span>
          </w-avatar>
          <div class="min-w-0 flex-1">
            <div class="text-body2 font-medium wrap-anywhere">{{ reply.authorName }}</div>
            <div class="text-caption text-grey-6">{{ relativeDate(reply.createdAt) }}</div>
          </div>
          <comment-actions
            v-if="state.editing !== reply.id"
            :comment-id="reply.id"
            :content="reply.content"
            :can-reply="canWrite"
            :can-edit="mayModify(reply)"
            @reply="replyTo(reply)"
            @edit="startEdit(reply.id, reply.content)"
            @delete="deleteReply(reply)" />
        </div>
        <page-comment-editor
          v-if="state.editing === reply.id"
          class="pt-2"
          compact
          v-model="state.draft"
          cancelable
          :rows="2"
          :busy="state.busy"
          :submit-label="t(`common.actions.save`)"
          @submit="saveReply(reply)"
          @cancel="state.editing = null" />
        <div
          v-else
          class="page-comment-body pt-1"
          v-html="
            renderComment(reply.content, mentions, {
              cardLinks: true,
              selfId: reply.id,
              linkLabel: t('common.comments.linkedComment')
            })
          " />
        <comment-link-previews
          v-if="state.editing !== reply.id"
          :content="reply.content"
          :self-id="reply.id" />
        <page-comment-reactions :comment="reply" />
      </template>
    </div>
    <!-- -> Answering, with `@` completing a handle as it does everywhere else a comment is written -->
    <page-comment-editor
      v-if="canWrite"
      ref="composeEl"
      class="page-annotation-thread-compose"
      compact
      v-model="state.reply"
      :rows="2"
      :busy="state.busy"
      :placeholder="t(`common.comments.replyPlaceholder`)"
      :submit-label="t(`common.comments.reply`)"
      @submit="postReply" />
    <div class="page-annotation-thread-footer flex items-center gap-1">
      <w-btn
        flat
        no-caps
        size="12px"
        padding="none xs"
        color="primary"
        icon="la:comments"
        :label="t(`common.comments.annotationViewComment`)"
        @click="emit(`view-comment`, item.comment.id)" />
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { confirm } from '@/composables/dialog'
import { notify } from '@/composables/notify'

import { useSiteStore } from '@/stores/site'
import { usePageStore } from '@/stores/page'
import { useUserStore } from '@/stores/user'

import { apiErrorMessage } from '@/helpers/apiError'
import { avatarColorFor } from '@/helpers/avatarColors'
import { relativeDate } from '@/helpers/datetime'
import { renderComment } from '@/renderers/comment'
import { replyPrefill } from '@/helpers/commentThreads'

import CommentActions from '@/components/CommentActions.vue'
import CommentLinkPreviews from '@/components/CommentLinkPreviews.vue'

import PageCommentEditor from '@/components/PageCommentEditor.vue'
import PageCommentLabels from '@/components/PageCommentLabels.vue'
import PageCommentReactions from '@/components/PageCommentReactions.vue'

/**
 * One annotation's whole conversation, in the margin beside its passage: the note, the replies under
 * the comment it was posted in, a box to answer in, reactions on each message, the thread's labels, and
 * resolving -- what the Talk view offers about the same thread, without leaving the article.
 *
 * Every change goes straight to the server and then asks the margin to load the discussion again
 * (`changed`), so what is drawn is always what is stored; the reactions and labels show their own
 * change at once and are confirmed by that load.
 *
 * Permissions are decided as the Talk view decides them (`PageTalk.vue`), and as the server checks them.
 */
const props = defineProps({
  /** `{ annotation, comment, replies }` -- see `PageAnnotationsLayer.vue`. */
  item: {
    type: Object,
    required: true
  },
  mentions: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['changed', 'view-comment'])

const siteStore = useSiteStore()
const pageStore = usePageStore()
const userStore = useUserStore()

const { t } = useI18n()

const state = reactive({
  reply: '',
  /** The id of the message being edited -- the annotation's for its note, a reply's for the reply. */
  editing: null,
  draft: '',
  busy: false,
  /** A long thread opened out in full. See `shownReplies`. */
  expanded: false
})

/** Past three replies the card opens on the last two, with the rest behind a button over them. */
const shownReplies = computed(() =>
  state.expanded || props.item.replies.length <= 3
    ? props.item.replies
    : props.item.replies.slice(-2)
)

const hiddenReplyCount = computed(() => props.item.replies.length - shownReplies.value.length)

const canModerate = computed(() => userStore.pagePermissions.includes('manage:comments'))
const canReview = computed(() => userStore.pagePermissions.includes('review:pages'))
const canWrite = computed(
  () =>
    userStore.authenticated &&
    pageStore.allowComments &&
    userStore.pagePermissions.includes('write:comments')
)

const isResolved = computed(() => Boolean(props.item.annotation.resolvedAt))

const mayResolve = computed(
  () =>
    canModerate.value ||
    canReview.value ||
    (canWrite.value && props.item.comment.authorId === userStore.id)
)

const composeEl = ref(null)

/** Reply, from a message's menu: the box at the foot of the thread, started with that message quoted. */
function replyTo(comment) {
  state.reply = replyPrefill(comment, userStore.id)
  nextTick(() => composeEl.value?.focus())
}

function mayModify(comment) {
  return (
    canModerate.value ||
    (userStore.pagePermissions.includes('write:comments') &&
      Boolean(comment.authorId) &&
      comment.authorId === userStore.id)
  )
}

function initialOf(name) {
  return (name || '?').trim().charAt(0).toUpperCase()
}

function startEdit(id, text) {
  state.editing = id
  state.draft = text
}

/**
 * One request, its failure reported in full, and the margin loaded again whichever way it went --
 * a refusal is often the discussion having changed under the reader.
 */
async function run(request, failure) {
  state.busy = true
  try {
    await request()
    state.editing = null
  } catch (err) {
    notify({ type: 'negative', message: t(failure), caption: apiErrorMessage(err) })
  }
  state.busy = false
  emit('changed')
}

async function postReply() {
  const content = state.reply.trim()
  if (!content) {
    return
  }
  await run(async () => {
    await API_CLIENT.post(`sites/${siteStore.id}/pages/${pageStore.id}/comments`, {
      json: { content, parentId: props.item.comment.id }
    })
    state.reply = ''
  }, 'common.comments.postFailed')
}

function saveAnnotation() {
  return run(
    () =>
      API_CLIENT.put(`sites/${siteStore.id}/annotations/${props.item.annotation.id}`, {
        json: { note: state.draft }
      }),
    'common.comments.annotationUpdateFailed'
  )
}

function saveReply(reply) {
  return run(
    () =>
      API_CLIENT.put(`sites/${siteStore.id}/comments/${reply.id}`, {
        json: { content: state.draft }
      }),
    'common.comments.updateFailed'
  )
}

function toggleResolved() {
  return run(
    () =>
      API_CLIENT.put(`sites/${siteStore.id}/annotations/${props.item.annotation.id}/resolved`, {
        json: { resolved: !isResolved.value }
      }),
    'common.comments.annotationUpdateFailed'
  )
}

function deleteAnnotation() {
  confirm({
    title: t('common.comments.annotationDeleteTitle'),
    message: t('common.comments.annotationDeleteWarn'),
    cancel: true,
    color: 'negative',
    okLabel: t('common.actions.delete')
  }).onOk(() =>
    run(
      () => API_CLIENT.delete(`sites/${siteStore.id}/annotations/${props.item.annotation.id}`),
      'common.comments.annotationDeleteFailed'
    )
  )
}

function deleteThread() {
  confirm({
    title: t('common.comments.deleteThreadTitle'),
    message: t('common.comments.deleteThreadWarn'),
    cancel: true,
    color: 'negative',
    okLabel: t('common.actions.delete')
  }).onOk(() =>
    run(
      () =>
        API_CLIENT.delete(`sites/${siteStore.id}/comments/${props.item.comment.id}`, {
          searchParams: { withReplies: true }
        }),
      'common.comments.deleteFailed'
    )
  )
}

function deleteReply(reply) {
  confirm({
    title: t('common.comments.deleteConfirmTitle'),
    message: t('common.comments.deleteWarn'),
    cancel: true,
    color: 'negative',
    okLabel: t('common.actions.delete')
  }).onOk(() =>
    run(
      () => API_CLIENT.delete(`sites/${siteStore.id}/comments/${reply.id}`),
      'common.comments.deleteFailed'
    )
  )
}
</script>

<style lang="scss">
.page-annotation-thread {
  cursor: default;

  /* -> Text and reactions line up under the name, past the avatar, as in a chat thread */
  .page-annotation-thread-msg > .page-comment-body,
  .page-annotation-thread-msg > .page-comment-reactions {
    padding-inline-start: 32px;
  }

  .page-annotation-thread-msg > .page-comment-linkcard {
    margin-inline-start: 32px;
  }
}

.page-annotation-thread-msg {
  &.is-reply {
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid #f1f3f5;

    @at-root .body--dark & {
      border-top-color: rgba(255, 255, 255, 0.06);
    }

    > .page-comment-body,
    > .page-comment-reactions {
      padding-inline-start: 28px;
      font-size: 13px;
    }
  }

  .is-resolved {
    opacity: 0.55;
    text-decoration: line-through;
  }
}

.page-annotation-thread-earlier {
  display: block;
  margin-top: 10px;
  padding: 0;
  border: 0;
  background: none;
  color: $primary;
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.page-annotation-thread-compose {
  margin-top: 12px;
}

/* -> The card's own footer, bled to its edges (the card pads 12px 14px) */
.page-annotation-thread-footer {
  margin: 12px -14px -12px;
  padding: 6px 8px;
  border-top: 1px solid #e9ecef;
  border-radius: 0 0 8px 8px;
  background-color: #f8f9fa;

  @at-root .body--dark & {
    border-top-color: rgba(255, 255, 255, 0.06);
    background-color: rgba(255, 255, 255, 0.03);
  }
}
</style>
