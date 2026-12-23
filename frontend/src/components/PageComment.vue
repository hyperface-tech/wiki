<template>
  <!-- -> The id is what the view scrolls to once a comment has been posted from the annotator -->
  <div
    class="page-comment"
    :id="`comment-${comment.id}`"
    :class="{ 'is-reply': Boolean(comment.parentId), 'is-deleted': comment.isDeleted }">
    <!--
      What is left of a deleted comment that has replies: a note in its place, so the replies under it
      still read as answers to something. Nothing of the comment is served to draw here -- no author,
      no text. The one action is a moderator's: taking the whole thread, which is all that is left of
      it to delete.
    -->
    <div class="page-comment-main">
      <template v-if="comment.isDeleted">
        <div class="page-comment-avatar">
          <w-avatar size="26px" color="grey-3" text-color="grey-6">
            <w-icon name="la:comment-slash" />
          </w-avatar>
        </div>
        <div class="page-comment-deleted flex-1">{{ t('common.comments.deleted') }}</div>
        <w-btn
          v-if="canDeleteThread"
          class="page-comment-tool"
          flat
          round
          dense
          size="13px"
          icon="tabler:trash-x"
          :aria-label="t(`common.comments.deleteThread`)"
          :disable="busy"
          @click="$emit(`delete-thread`, comment)">
          <w-tooltip>{{ t('common.comments.deleteThread') }}</w-tooltip>
        </w-btn>
      </template>
      <template v-else>
        <div class="page-comment-avatar">
          <w-avatar
            :size="comment.parentId ? `20px` : `26px`"
            :color="avatarColor"
            text-color="white">
            <img v-if="comment.authorHasAvatar" :src="`/_user/${comment.authorId}/avatar`" alt="" />
            <span v-else>{{ initial }}</span>
          </w-avatar>
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-baseline gap-x-2">
            <!--
          A link only where there is a profile to open. A guest has no account behind the name, and
          neither has a comment whose author was deleted -- in both cases the name is a copy the row
          kept, and nothing is there to link to.
        -->
            <router-link
              v-if="comment.authorId"
              class="text-body2 font-medium page-comment-author"
              :to="`/_user/${comment.authorId}`">
              {{ comment.authorName }}
            </router-link>
            <span class="text-body2 font-medium" v-else>{{ comment.authorName }}</span>
            <span class="text-caption text-grey-6" v-if="comment.authorHandle">
              @{{ comment.authorHandle }}
            </span>
            <w-chip v-if="comment.isGuest" size="xs" color="grey-4" text-color="grey-8">
              {{ t('common.comments.guest') }}
            </w-chip>
            <!--
              When, at the far end of the line: who said it is what the eye looks for first, and the
              date is what it checks afterwards. Relative, with the moment itself on hover -- "3 days
              ago" is what a discussion is read by, and the exact time is what settles an argument
              about which came first.
            -->
            <span class="page-comment-when text-caption text-grey-6">
              <time :datetime="comment.createdAt">
                {{ relativeDate(comment.createdAt) }}
                <w-tooltip>{{ fullDate }}</w-tooltip>
              </time>
              <!-- -> Only when it is actually true of this comment, and without repeating the date: what
                   a reader needs to know is that what they are reading is not what was first posted -->
              <span v-if="wasEdited"> &middot; {{ t('common.comments.edited') }}</span>
            </span>
            <!-- -> What the thread is about, on the comment that starts it, after the time -->
            <page-comment-labels v-if="!comment.parentId" part="chips" :comment="comment" />
            <!--
              Confluence's two controls, and all a message shows of what can be done with it: settling
              the thread, on the message that starts one about passages of the article, and the rest
              behind one menu.
            -->
            <span class="page-comment-tools">
              <w-btn
                v-if="resolvable"
                class="page-comment-tool page-comment-resolve"
                :class="{ 'is-resolved': resolved }"
                flat
                round
                dense
                size="13px"
                :icon="resolved ? `tabler:circle-check-filled` : `tabler:circle-check`"
                :aria-label="
                  resolved
                    ? t(`common.comments.annotationReopen`)
                    : t(`common.comments.annotationResolve`)
                "
                :aria-pressed="resolved"
                :disable="busy"
                @click="$emit(`resolve-thread`)">
                <w-tooltip>{{
                  resolved
                    ? t('common.comments.annotationReopen')
                    : t('common.comments.annotationResolve')
                }}</w-tooltip>
              </w-btn>
              <!-- -> Turns into a tick for a moment once the link is on the clipboard -->
              <w-btn
                v-if="!comment.isDeleted"
                class="page-comment-tool"
                :class="{ 'is-copied': linkCopied }"
                flat
                round
                dense
                size="13px"
                :icon="linkCopied ? `tabler:check` : `tabler:link`"
                :aria-label="
                  linkCopied ? t(`common.comments.linkCopied`) : t(`common.comments.copyLink`)
                "
                @click="copyLink">
                <w-tooltip>{{
                  linkCopied ? t('common.comments.linkCopied') : t('common.comments.copyLink')
                }}</w-tooltip>
              </w-btn>
              <w-btn
                v-if="hasActions"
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
                    <w-item
                      v-if="canReply && !comment.isDeleted"
                      clickable
                      @click="$emit(`reply`, comment)">
                      <w-item-section avatar
                        ><w-icon name="tabler:arrow-back-up" size="sm"
                      /></w-item-section>
                      <w-item-section>{{ t('common.comments.reply') }}</w-item-section>
                    </w-item>
                    <w-item
                      v-if="canEdit && !comment.isDeleted"
                      clickable
                      @click="$emit(`edit`, comment)">
                      <w-item-section avatar
                        ><w-icon name="tabler:pencil" size="sm"
                      /></w-item-section>
                      <w-item-section>{{ t('common.actions.edit') }}</w-item-section>
                    </w-item>
                    <w-item clickable @click="copyLink">
                      <w-item-section avatar
                        ><w-icon name="tabler:link" size="sm"
                      /></w-item-section>
                      <w-item-section>{{ t('common.comments.copyLinkRow') }}</w-item-section>
                    </w-item>
                    <w-item
                      v-if="comment.content && !comment.isDeleted"
                      clickable
                      @click="copyText">
                      <w-item-section avatar
                        ><w-icon name="tabler:copy" size="sm"
                      /></w-item-section>
                      <w-item-section>{{ t('common.comments.copyText') }}</w-item-section>
                    </w-item>
                    <w-separator v-if="hasEditRows" class="my-1" />
                    <!-- -> A passage's own note and the passage itself, one pair of rows per passage -->
                    <template v-for="annotation of comment.annotations ?? []" :key="annotation.id">
                      <w-item
                        v-if="canEditNotes"
                        clickable
                        @click="$emit(`edit-annotation`, annotation)">
                        <w-item-section avatar
                          ><w-icon name="tabler:note" size="sm"
                        /></w-item-section>
                        <w-item-section>{{
                          t('common.comments.annotationEditNote')
                        }}</w-item-section>
                      </w-item>
                      <w-item
                        v-if="canResolve"
                        class="text-negative"
                        clickable
                        @click="$emit(`delete-annotation`, annotation)">
                        <w-item-section avatar
                          ><w-icon name="tabler:highlight-off" size="sm"
                        /></w-item-section>
                        <w-item-section>{{ t('common.comments.annotationRemove') }}</w-item-section>
                      </w-item>
                    </template>
                    <w-separator v-if="canDelete || canDeleteThread" class="my-1" />
                    <w-item
                      v-if="canDelete && !comment.isDeleted"
                      class="text-negative"
                      clickable
                      @click="$emit(`delete`, comment)">
                      <w-item-section avatar
                        ><w-icon name="tabler:trash" size="sm"
                      /></w-item-section>
                      <w-item-section>{{ t('common.actions.delete') }}</w-item-section>
                    </w-item>
                    <w-item
                      v-if="canDeleteThread && !comment.parentId"
                      class="text-negative"
                      clickable
                      @click="$emit(`delete-thread`, comment)">
                      <w-item-section avatar
                        ><w-icon name="tabler:trash-x" size="sm"
                      /></w-item-section>
                      <w-item-section>{{ t('common.comments.deleteThread') }}</w-item-section>
                    </w-item>
                  </w-list>
                </w-menu>
              </w-btn>
            </span>
          </div>
          <!--
            The status change this comment was posted with, on a feedback board's idea: the comment
            is the maintainer explaining it, so the change is said over the top of what they wrote.
          -->
          <div class="page-comment-status" v-if="comment.statusChange">
            <i18n-t keypath="common.feedback.statusChanged" tag="span" scope="global">
              <template #from>
                <feedback-status-badge :status="comment.statusChange.from" size="sm" />
              </template>
              <template #to>
                <feedback-status-badge :status="comment.statusChange.to" size="sm" />
              </template>
            </i18n-t>
          </div>
          <page-comment-editor
            class="pt-2"
            v-if="editing"
            v-model="draft"
            cancelable
            :allow-empty="hasAnnotations"
            :rows="3"
            :busy="busy"
            :submit-label="t(`common.comments.updateComment`)"
            @submit="$emit(`save`, { id: comment.id, content: draft })"
            @cancel="$emit(`cancel-edit`)" />
          <template v-else>
            <!--
          `v-html` on output this app rendered a moment ago, from markdown with raw HTML disabled --
          see `renderers/comment.js`, where that is the whole security boundary. Nothing stored is
          HTML, so there is no older sanitizer's work being trusted here.
        -->
            <div class="page-comment-body" v-html="rendered" />
            <comment-link-previews :content="comment.content" :self-id="comment.id" />
            <!--
          The passages of the article this comment is about, each with its note. A resolved one stays,
          dimmed and struck through: it is part of what was said, and the thread may still be talking
          about it.
        -->
            <ol class="page-comment-annotations" v-if="hasAnnotations">
              <li
                v-for="annotation of comment.annotations"
                :key="annotation.id"
                class="page-comment-annotation"
                :class="{ 'is-resolved': Boolean(annotation.resolvedAt) }">
                <div class="min-w-0 flex-1">
                  <!-- -> Over to the passage, as the arrow at the end of the row is -->
                  <div
                    class="page-annotation-quote is-link"
                    :class="{ 'is-lost': isLost(annotation) }"
                    role="link"
                    tabindex="0"
                    @click="$emit(`locate-annotation`, annotation)"
                    @keydown.enter="$emit(`locate-annotation`, annotation)">
                    {{ annotation.anchor.exact }}
                  </div>
                  <!-- -> The page was edited and this text is gone: the thread lives here alone now -->
                  <div v-if="isLost(annotation)" class="page-annotation-lost">
                    <w-icon name="tabler:alert-triangle" size="13px" />
                    {{ t('common.comments.annotationLostBadge') }}
                    <w-tooltip>{{ t('common.comments.annotationLost') }}</w-tooltip>
                  </div>
                  <div v-if="editingAnnotationId === annotation.id">
                    <w-input
                      type="textarea"
                      dense
                      hide-bottom-space
                      :rows="2"
                      :aria-label="t(`common.comments.annotationNotePlaceholder`)"
                      :disable="annotationBusy === annotation.id"
                      v-model="noteDraft" />
                    <div class="flex justify-end gap-1 pt-1">
                      <w-btn
                        flat
                        no-caps
                        size="12px"
                        padding="none sm"
                        color="grey"
                        :label="t(`common.actions.cancel`)"
                        :disable="annotationBusy === annotation.id"
                        @click="$emit(`cancel-annotation-edit`)" />
                      <w-btn
                        unelevated
                        no-caps
                        size="12px"
                        padding="none sm"
                        color="primary"
                        :label="t(`common.actions.save`)"
                        :loading="annotationBusy === annotation.id"
                        :disable="noteDraft.trim().length < 1"
                        @click="$emit(`save-annotation`, { id: annotation.id, note: noteDraft })" />
                    </div>
                  </div>
                  <template v-else>
                    <div
                      class="page-comment-body page-comment-annotation-note"
                      v-html="renderComment(annotation.note, mentions)" />
                    <div class="flex flex-wrap items-center gap-1 pt-1">
                      <span
                        class="page-comment-annotation-state text-caption"
                        v-if="annotation.resolvedAt">
                        <w-icon name="la:check-circle" size="1.1em" />
                        {{
                          annotation.resolvedByName
                            ? t('common.comments.annotationResolvedBy', {
                                name: annotation.resolvedByName
                              })
                            : t('common.comments.annotationResolved')
                        }}
                      </span>
                      <w-btn
                        v-if="canResolve"
                        class="page-comment-annotation-resolve"
                        size="12px"
                        padding="none xs"
                        flat
                        no-caps
                        :color="annotation.resolvedAt ? `grey` : `grey-8`"
                        :icon="annotation.resolvedAt ? `la:undo` : `la:check`"
                        :label="
                          annotation.resolvedAt
                            ? t(`common.comments.annotationReopen`)
                            : t(`common.comments.annotationResolve`)
                        "
                        :disable="annotationBusy === annotation.id"
                        @click="toggleResolved(annotation)" />
                      <w-btn
                        v-if="canEditNotes"
                        size="12px"
                        padding="none xs"
                        flat
                        no-caps
                        color="grey"
                        icon="la:pen"
                        :label="t(`common.actions.edit`)"
                        :disable="annotationBusy === annotation.id"
                        @click="$emit(`edit-annotation`, annotation)" />
                      <w-btn
                        v-if="canResolve"
                        size="12px"
                        padding="none xs"
                        flat
                        no-caps
                        color="grey"
                        icon="la:trash"
                        :label="t(`common.actions.delete`)"
                        :disable="annotationBusy === annotation.id"
                        @click="$emit(`delete-annotation`, annotation)" />
                    </div>
                  </template>
                </div>
                <!--
              Over to the passage in the article. A different icon where the passage can no longer be
              found, decided before the click rather than after it, so a reader can see at a glance
              which remarks are about text that has since changed.
            -->
                <w-btn
                  class="page-comment-annotation-goto"
                  :class="{ 'is-lost': isLost(annotation) }"
                  flat
                  round
                  dense
                  size="12px"
                  :color="isLost(annotation) ? `grey` : `primary`"
                  :icon="isLost(annotation) ? `la:unlink` : `la:arrow-right`"
                  :aria-label="
                    isLost(annotation)
                      ? t(`common.comments.annotationLostTitle`)
                      : t(`common.comments.annotationGoTo`)
                  "
                  @click="$emit(`locate-annotation`, annotation)">
                  <w-tooltip anchor="center left" self="center right">
                    {{
                      isLost(annotation)
                        ? t('common.comments.annotationLostTitle')
                        : t('common.comments.annotationGoTo')
                    }}
                  </w-tooltip>
                </w-btn>
              </li>
            </ol>
          </template>
          <page-comment-reactions v-if="!editing" :comment="comment">
            <page-comment-labels
              v-if="!comment.parentId"
              part="button"
              :comment="comment"
              :can-edit="canResolve" />
          </page-comment-reactions>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { notify } from '@/composables/notify'

import { relativeDate } from '@/helpers/datetime'
import { avatarColorFor } from '@/helpers/avatarColors'
import { copyToClipboard } from '@/helpers/clipboard'
import { renderComment } from '@/renderers/comment'

import { useUserStore } from '@/stores/user'

import CommentLinkPreviews from '@/components/CommentLinkPreviews.vue'
import FeedbackStatusBadge from '@/components/FeedbackStatusBadge.vue'
import PageCommentEditor from '@/components/PageCommentEditor.vue'
import PageCommentLabels from '@/components/PageCommentLabels.vue'
import PageCommentReactions from '@/components/PageCommentReactions.vue'

/**
 * One comment, in the list or being edited in place.
 *
 * Which of the three actions it offers is decided by whoever owns the list -- who may moderate this
 * page, and whose comment this is, are questions about the reader rather than about the comment, so
 * they arrive as props and nothing is worked out here.
 */
const props = defineProps({
  comment: {
    type: Object,
    required: true
  },
  /** The handles that resolved to somebody, for the whole page. See `renderers/comment.js`. */
  mentions: {
    type: Array,
    default: () => []
  },
  canReply: {
    type: Boolean,
    default: false
  },
  canEdit: {
    type: Boolean,
    default: false
  },
  canDelete: {
    type: Boolean,
    default: false
  },
  /** On a deleted comment's placeholder: may take the whole thread under it. A moderator's call. */
  canDeleteThread: {
    type: Boolean,
    default: false
  },
  busy: {
    type: Boolean,
    default: false
  },
  /**
   * Which of its annotations can still be found in the article, by id. One missing from the map has
   * not been looked for yet, and is offered as findable -- the click looks again either way.
   */
  annotationsFound: {
    type: Object,
    default: () => ({})
  },
  /** May resolve, reopen and delete its annotations: the author, `review:pages` or `manage:comments`. */
  canResolve: {
    type: Boolean,
    default: false
  },
  /** May rewrite the notes of its annotations -- the same people who may edit the comment. */
  canEditNotes: {
    type: Boolean,
    default: false
  },
  /** The annotation whose note is being edited, if it is one of these. Owned by the list, as `editing` is. */
  editingAnnotationId: {
    type: String,
    default: null
  },
  /** Whether this message starts a thread about passages that this reader may settle. */
  resolvable: {
    type: Boolean,
    default: false
  },
  /** Whether that thread is settled: every passage of it resolved. */
  resolved: {
    type: Boolean,
    default: false
  },
  /** The annotation a request is out for, if it is one of these. */
  annotationBusy: {
    type: String,
    default: ''
  },
  /**
   * Whether this comment is the one being edited.
   *
   * Owned by the list rather than by the comment, because only the list knows when an edit is over:
   * a save is a request, and the box has to stay open and keep what was typed when one fails.
   */
  editing: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits([
  'reply',
  'edit',
  'cancel-edit',
  'save',
  'delete',
  'delete-thread',
  'resolve-thread',
  'locate-annotation',
  'resolve-annotation',
  'edit-annotation',
  'cancel-annotation-edit',
  'save-annotation',
  'delete-annotation'
])

// STORES

const userStore = useUserStore()

// I18N

const { t } = useI18n()

// DATA

const draft = ref('')
/** The note of the annotation being edited, as it is being rewritten. */
const noteDraft = ref('')

// COMPUTED

const rendered = computed(() =>
  renderComment(props.comment.content, props.mentions, {
    cardLinks: true,
    selfId: props.comment.id,
    linkLabel: t('common.comments.linkedComment')
  })
)

/** The moment it was posted, in full, for the tooltip on the relative date. */
const fullDate = computed(() => userStore.formatDateTime(t, props.comment.createdAt))

const hasAnnotations = computed(() => (props.comment.annotations?.length ?? 0) > 0)

/** Whether the menu has anything in it. Copy Link is always there, so only an edit empties it. */
const hasActions = computed(() => !props.editing)

/**
 * Whether this comment has been changed since it was posted.
 *
 * A second of slack, because the two timestamps are written by two statements: the row is inserted
 * with both defaulting to `now()`, and a comment that was never touched should not read as edited
 * because those two calls landed on either side of a microsecond.
 */
const wasEdited = computed(() => {
  const created = Temporal.Instant.from(props.comment.createdAt)
  const updated = Temporal.Instant.from(props.comment.updatedAt)
  return created.until(updated).total('seconds') > 1
})

const initial = computed(() => (props.comment.authorName || '?').trim().charAt(0).toUpperCase())

/**
 * One colour per author, so a thread reads as who said what at a glance. An account is keyed on its
 * id, which survives a rename; a guest has no account behind the name, so the name is all there is --
 * the same name posting twice is the same colour, which is also what the reader would assume.
 */
const avatarColor = computed(() =>
  avatarColorFor(
    props.comment.authorId
      ? props.comment.authorId
      : `guest:${(props.comment.authorName || '').trim().toLowerCase()}`
  )
)

// METHODS

/**
 * Put a link to this comment on the clipboard: the page as it is addressed now, with `#comment-<id>`,
 * which opens the page on its Talk view and scrolls to the comment (`viewFromHash` in
 * `pages/Index.vue`). The query is left off -- it says something about this reader's visit, not about
 * the comment.
 */
/** Whether the link was just copied, which the button says for `COPIED_MS` instead of a toast. */
const linkCopied = ref(false)
const COPIED_MS = 1500
let copiedTimer = 0

async function copyLink() {
  const { origin, pathname } = window.location
  try {
    await copyToClipboard(`${origin}${pathname}#comment-${props.comment.id}`)
    linkCopied.value = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => {
      linkCopied.value = false
    }, COPIED_MS)
  } catch (err) {
    notify({ type: 'negative', message: err.message })
  }
}

async function copyText() {
  try {
    await copyToClipboard(props.comment.content)
    notify({ type: 'positive', message: t('common.comments.textCopied') })
  } catch (err) {
    notify({ type: 'negative', message: err.message })
  }
}

/** Whether the menu has anything between the copy rows and the delete ones to set them apart from. */
const hasEditRows = computed(
  () =>
    (props.canReply || props.canEdit || props.canEditNotes || props.canResolve) &&
    !props.comment.isDeleted
)

onBeforeUnmount(() => clearTimeout(copiedTimer))

/** Whether an annotation's passage was looked for in the article and not found. */
function isLost(annotation) {
  return props.annotationsFound[annotation.id] === false
}

function toggleResolved(annotation) {
  emit('resolve-annotation', { annotation, resolved: !annotation.resolvedAt })
}

// WATCHERS

// -> As for the comment itself: filled from the note as it stands the moment the box opens
watch(
  () => props.editingAnnotationId,
  (id) => {
    noteDraft.value = props.comment.annotations?.find((a) => a.id === id)?.note ?? ''
  },
  { immediate: true }
)

// -> The box is filled from the comment as it stands the moment it opens, and emptied when it closes
//    so that re-opening it never shows a draft from an edit that was abandoned
watch(
  () => props.editing,
  (isEditing) => {
    draft.value = isEditing ? props.comment.content : ''
  },
  { immediate: true }
)
</script>

<style lang="scss">
/*
  One message of a thread, flat inside the thread's card (`.page-talk-thread` in `PageTalk.vue`), as
  Docmost draws a discussion: the comment that starts it, then its replies under a hairline each, a
  size smaller -- no card of their own and no stepping in, which a 380px sidebar has no room for.
*/
.page-comment {
  position: relative;
  /* -> Where a scroll to the comment stops (`#comment-<id>`), a little short of it */
  scroll-margin-top: 24px;
  color: #212529;

  @at-root .body--dark & {
    color: rgba(255, 255, 255, 0.87);
  }

  /*
    A reply, told apart from the message that starts the thread as Confluence tells it: stepped in
    under that message's text, hung off a line coming down from its avatar.
  */
  &.is-reply {
    &::before {
      content: '';
      position: absolute;
      top: 0;
      bottom: 0;
      left: 24px;
      width: 2px;
      border-radius: 1px;
      background-color: #e9ecef;

      @at-root .body--dark & {
        background-color: rgba(255, 255, 255, 0.1);
      }
    }

    // -> A hairline over each reply, from its text to the edge, leaving the thread line unbroken
    .page-comment-main {
      padding-block: 8px;
      padding-inline-start: 46px;
      background: linear-gradient(#e9ecef, #e9ecef) 46px 0 / calc(100% - 58px) 1px no-repeat;

      @at-root .body--dark & {
        background-image: linear-gradient(rgba(255, 255, 255, 0.08), rgba(255, 255, 255, 0.08));
      }
    }

    .page-comment-body {
      font-size: 13px;
    }
  }
}

/*
  The comment a `#comment-<id>` link was followed to, so the reader can tell which card in a column of
  look-alike ones they were sent to. Keyed off the class `helpers/anchors.js` leaves on it, as a
  landed footnote is -- keep the name in step with `LANDED_CLASS` there. A ring rather than a wider
  border, so the card's contents and the thread line drawn from its edge do not move.
*/
.page-comment.is-anchor-landed {
  border-radius: 8px;
  background-color: rgb(34 139 230 / 0.1);
  box-shadow: inset 0 0 0 1px rgb(34 139 230 / 0.55);
  animation: page-comment-landed 2.4s ease-out;
}

// -> A flash of highlighter on arrival, settling to the blue that stays while it is the one linked to
@keyframes page-comment-landed {
  0%,
  35% {
    background-color: rgb(250 176 5 / 0.28);
  }

  100% {
    background-color: rgb(34 139 230 / 0.1);
  }
}

.page-comment-main {
  display: flex;
  gap: 8px;
  padding: 10px 12px;
}

.page-comment-avatar {
  flex: none;
  padding-top: 2px;
}

.page-comment-when {
  white-space: nowrap;
}

/* -> The status change a feedback idea's comment came with, between the byline and the text */
.page-comment-status {
  display: flex;
  align-items: center;
  margin-top: 6px;
  font-size: 0.8rem;

  .w-chip {
    margin: 0 2px;
  }
}

.page-comment-author {
  color: inherit;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

/*
  The typography of a comment, which is deliberately NOT the article's.

  `_page-contents.scss` styles what a page author writes -- headings that join the page outline,
  tables, admonitions -- and a comment has none of that available to it (see `renderers/comment.js`).
  What is left is prose, quotes, lists and code, at the size of the surrounding interface rather than
  of an article.
*/
.page-comment-body {
  font-size: 13.5px;
  line-height: 1.5;
  word-break: break-word;

  > *:first-child {
    margin-top: 0;
  }

  > *:last-child {
    margin-bottom: 0;
  }

  p {
    margin: 0 0 8px;
  }

  ul,
  ol {
    margin: 0 0 8px;
    padding-left: 24px;
    list-style: revert;
  }

  blockquote {
    margin: 0 0 8px;
    padding: 2px 0 2px 12px;
    border-left: 3px solid rgba(0, 0, 0, 0.12);
    color: rgba(0, 0, 0, 0.66);

    @at-root .body--dark & {
      border-left-color: rgba(255, 255, 255, 0.24);
      color: rgba(255, 255, 255, 0.82);
    }
  }

  code {
    font-family: var(--font-mono, monospace);
    font-size: 0.9em;
  }

  /*
    The chip is for code in a sentence only. Scoped by selector rather than undone inside a block,
    because the undoing lost: the dark theme's tint is stated through `.body--dark`, which outweighs
    a `pre code` reset, and every line of a block came out with a second background over the block's.
  */
  :not(pre) > code {
    padding: 1px 4px;
    border-radius: 3px;
    background-color: rgba(0, 0, 0, 0.06);

    @at-root .body--dark & {
      background-color: rgba(255, 255, 255, 0.1);
    }
  }

  pre {
    margin: 0 0 8px;
    padding: 8px 10px;
    border-radius: 4px;
    overflow-x: auto;
    background-color: rgba(0, 0, 0, 0.06);

    @at-root .body--dark & {
      background-color: rgba(255, 255, 255, 0.08);
    }
  }

  a {
    color: $primary;
  }

  .comment-mention {
    font-weight: 600;
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }
}

/*
  The note a deleted comment leaves for its replies: as tall as the avatar beside it and no taller,
  in grey, so the thread reads on past it. The avatar is a muted circle rather than nothing, because
  the line down to the replies is drawn from where an avatar sits.
*/
.page-comment-deleted {
  flex: 1;
  align-self: center;
  font-size: 14px;
  font-style: italic;
  color: $grey-6;
}

.page-comment.is-deleted .w-avatar {
  @at-root .body--dark & {
    background-color: rgba(255, 255, 255, 0.08) !important;
    color: rgba(255, 255, 255, 0.4) !important;
  }
}

/*
  A comment's annotations, under its text: each passage quoted, the note on it, and the way over to it
  in the article at the far end. Divided by rules rather than boxed, since they are parts of one card.
*/
.page-comment-annotations {
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.page-comment-annotation {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 0;
  border-top: 1px solid #f1f3f5;

  @at-root .body--dark & {
    border-top-color: rgba(255, 255, 255, 0.07);
  }

  /*
    Done, and still there to be read: dimmed, with what was quoted and what was said struck through.
    The controls and the line saying who resolved it are not struck -- they are about the annotation,
    not part of it.
  */
  &.is-resolved {
    .page-annotation-quote,
    .page-comment-annotation-note {
      opacity: 0.5;
      text-decoration: line-through;
    }
  }
}

.page-comment-annotation-state {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-inline-end: 4px;
  color: var(--q-positive);
}

.page-comment-annotation-goto {
  flex: none;
  margin-top: 2px;
}
</style>

<style lang="scss">
/*
  A passage's own controls, under its note: Edit and Delete, there while the message is pointed at.
  Resolving is the thread's, from the check in the byline, so the passage's own Resolve is not drawn
  -- the line saying who resolved it stays.
*/
.page-comment-annotation-resolve {
  display: none !important;
}

/*
  ... and its Edit and Remove are in the message's menu with everything else, and the way over to the
  passage is the quote itself -- so the row of buttons under a note is not drawn, and the arrow only
  where the passage is lost, as the one sign of it.
*/
.page-comment-annotation .w-btn:not(.page-comment-annotation-goto) {
  display: none !important;
}

.page-comment-annotation-goto {
  display: none !important;
}

/* -> A passage gone from the page: the quote greyed and dashed, and a chip saying why */
.page-comment .page-annotation-quote.is-lost {
  border-left-style: dashed;
  border-left-color: #adb5bd;
  color: #868e96;
  text-decoration: line-through;
  text-decoration-color: rgb(134 142 150 / 0.5);
}

.page-annotation-lost {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: -2px 0 6px;
  padding: 1px 8px;
  border-radius: 10px;
  background-color: #fff4e6;
  color: #d9480f;
  font-size: 11.5px;
  font-weight: 500;
  cursor: default;

  @at-root .body--dark & {
    background-color: rgb(253 126 20 / 0.15);
    color: #ffa94d;
  }
}

/* -> The quoted passage, Confluence's: a highlighter-yellow rule, and over to it on a click */
.page-comment .page-annotation-quote {
  margin-bottom: 6px;
  padding: 2px 0 2px 10px;
  border-left: 3px solid #fab005;
  background: none;
  color: #495057;

  @at-root .body--dark & {
    border-left-color: #fab005;
    background: none;
    color: rgba(255, 255, 255, 0.7);
  }

  &.is-link {
    cursor: pointer;

    &:hover {
      color: #212529;
      background-color: rgb(250 176 5 / 0.08);

      /* -> The dark ink above is for a light page; on a dark one the passage lightens instead */
      @at-root .body--dark & {
        color: #fff;
        background-color: rgb(250 176 5 / 0.16);
      }
    }
  }
}

/* -> A comment's passages sit under its text without rules or extra air between them */
.page-comment .page-comment-annotation {
  padding: 4px 0;
  border-top: 0;
}
</style>
