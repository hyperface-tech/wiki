<template>
  <div class="page-talk" :class="{ 'is-inline': inline }">
    <div class="page-talk-inline-title" v-if="inline">
      <w-icon name="la:comments" />
      <span class="pl-2">{{ t('common.feedback.discussion') }}</span>
      <span class="page-talk-inline-count" v-if="pageStore.commentsCount > 0">
        {{ pageStore.commentsCount }}
      </span>
    </div>
    <div class="py-6 text-center text-body2 text-grey-6" v-if="state.loading && !state.loaded">
      {{ t('common.comments.loading') }}
    </div>
    <template v-else>
      <div class="py-6 text-center" v-if="threads.length < 1">
        <div class="text-body2 text-grey-6">{{ t('common.comments.none') }}</div>
        <!-- -> Only to somebody who can take it up: to a reader who may not comment here, an
             invitation to be the first is an invitation to a button they do not have -->
        <div class="text-caption text-grey-6 pt-1" v-if="canWrite && isOpen">
          {{ t('common.comments.beFirst') }}
        </div>
      </div>
      <!-- -> Which threads to show: the ones still being worked through, or what was settled -->
      <div
        v-if="hasResolvable"
        class="page-talk-filter"
        role="radiogroup"
        :aria-label="t('common.comments.filterLabel')">
        <button
          v-for="choice of FILTERS"
          :key="choice"
          type="button"
          role="radio"
          class="page-talk-filter-btn"
          :class="{ 'is-active': state.filter === choice }"
          :aria-checked="state.filter === choice"
          @click="state.filter = choice">
          {{ t(`common.comments.filter.${choice}`) }}
          <span class="page-talk-filter-count">{{ filterCounts[choice] }}</span>
        </button>
      </div>
      <div v-if="threads.length > 0 && shownThreads.length < 1" class="page-talk-filter-empty">
        {{ t(`common.comments.filterEmpty.${state.filter}`) }}
      </div>
      <template v-for="thread of shownThreads" :key="thread.id">
        <div class="page-talk-thread" :class="{ 'is-resolved': isResolved(thread) }">
          <page-comment
            :class="{
              'is-reply-target': state.replyToId === thread.id && thread.replies.length > 0
            }"
            :comment="thread"
            :mentions="state.mentions"
            :can-reply="canWrite && isOpen"
            :can-edit="mayModify(thread)"
            :can-delete="mayModify(thread)"
            :busy="state.busy === thread.id"
            :editing="state.editingId === thread.id"
            :annotations-found="state.annotationsFound"
            :can-resolve="mayResolve(thread)"
            :resolvable="Boolean(thread.annotations?.length) && mayResolve(thread)"
            :resolved="isResolved(thread)"
            @resolve-thread="resolveThread(thread, !isResolved(thread))"
            :can-edit-notes="mayModify(thread)"
            :editing-annotation-id="state.editingAnnotationId"
            :annotation-busy="state.busy"
            :can-delete-thread="canModerate"
            @reply="startReply"
            @edit="startEdit"
            @cancel-edit="state.editingId = null"
            @save="saveComment"
            @delete="confirmDelete"
            @delete-thread="confirmDeleteThread"
            @locate-annotation="emit(`locate-annotation`, $event)"
            @resolve-annotation="resolveAnnotation"
            @edit-annotation="startAnnotationEdit"
            @cancel-annotation-edit="state.editingAnnotationId = null"
            @save-annotation="saveAnnotation"
            @delete-annotation="confirmDeleteAnnotation" />
          <!-- -> A long thread opens on its latest replies, the rest a click away above them -->
          <button
            v-if="hiddenReplyCount(thread) > 0"
            type="button"
            class="page-talk-earlier"
            @click="state.expanded[thread.id] = true">
            <w-icon name="tabler:messages" size="14px" />
            {{
              isResolved(thread)
                ? t('common.comments.showReplies', hiddenReplyCount(thread), {
                    count: hiddenReplyCount(thread)
                  })
                : t('common.comments.showEarlierReplies', hiddenReplyCount(thread), {
                    count: hiddenReplyCount(thread)
                  })
            }}
          </button>
          <page-comment
            v-for="reply of shownReplies(thread)"
            :key="reply.id"
            :class="{ 'is-reply-target': state.replyToId === reply.id }"
            :comment="reply"
            :mentions="state.mentions"
            :can-reply="canWrite && isOpen"
            :can-edit="mayModify(reply)"
            :can-delete="mayModify(reply)"
            :busy="state.busy === reply.id"
            :editing="state.editingId === reply.id"
            @reply="startReply"
            @edit="startEdit"
            @cancel-edit="state.editingId = null"
            @save="saveComment"
            @delete="confirmDelete" />
          <!--
            The reply box, under the thread it answers rather than under the comment inside it that
            was clicked: replies are one level deep, so every one of them lands at the bottom of this
            thread whichever message prompted it, and putting the box anywhere else would promise a
            nesting that does not exist.
          -->
          <div class="page-talk-reply" v-if="state.replyTo === thread.id">
            <div class="text-caption text-grey-6 pb-1">
              {{ t('common.comments.replyingTo', { name: state.replyToName }) }}
            </div>
            <page-comment-editor
              ref="replyEditor"
              compact
              v-model="state.replyDraft"
              v-model:author-name="state.authorName"
              v-model:author-email="state.authorEmail"
              cancelable
              :rows="2"
              :guest="isGuest"
              :busy="state.busy === `reply`"
              :placeholder="t(`common.comments.replyPlaceholder`)"
              :submit-label="t(`common.comments.postReply`)"
              @submit="postComment(thread.id)"
              @cancel="cancelReply" />
          </div>
          <!-- -> Answering, always one click away at the foot of an open thread, as in a chat -->
          <button
            v-else-if="canWrite && isOpen && !isResolved(thread)"
            type="button"
            class="page-talk-reply-pill"
            @click="startReply(thread, { quote: false })">
            <w-avatar size="20px" :color="avatarColorFor(userStore.id)" text-color="white">
              <img v-if="userStore.hasAvatar" :src="`/_user/current/avatar`" alt="" />
              <span v-else>{{ (userStore.name || '?').charAt(0).toUpperCase() }}</span>
            </w-avatar>
            <span>{{ t('common.comments.replyPlaceholder') }}</span>
          </button>
        </div>
      </template>
      <!--
        The four states the bottom of a talk page can be in, in the order they rule each other out:
        the page is closed to comments, the reader may not write here, they are not signed in on a
        wiki that does not take anonymous ones, or there is a box.
      -->
      <div class="py-4" ref="composeEl">
        <w-banner v-if="!isOpen" :class="bannerClass">
          {{
            isSettledIdea
              ? t('common.feedback.discussionClosed', {
                  status: t(`common.feedback.statuses.${pageStore.feedback.status}`)
                })
              : t('common.comments.closed')
          }}
        </w-banner>
        <w-banner v-else-if="!canWrite && !isGuest" :class="bannerClass">
          {{ t('common.comments.notAllowed') }}
        </w-banner>
        <div class="text-center py-2" v-else-if="!canWrite">
          <div class="text-body2 text-grey-6">{{ t('common.comments.signInToComment') }}</div>
          <w-btn
            class="mt-3"
            unelevated
            no-caps
            color="primary"
            icon="la:sign-in-alt"
            :label="t(`common.header.login`)"
            :to="loginTo" />
        </div>
        <page-comment-editor
          v-else
          ref="newEditor"
          compact
          :rows="2"
          v-model="state.draft"
          v-model:author-name="state.authorName"
          v-model:author-email="state.authorEmail"
          :guest="isGuest"
          :busy="state.busy === `new`"
          :placeholder="t(`common.comments.newPlaceholder`)"
          :submit-label="t(`common.comments.postComment`)"
          @submit="postComment(null)" />
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import { useDark } from '@/composables/dark'
import { confirm } from '@/composables/dialog'
import { notify } from '@/composables/notify'

import { usePageStore } from '@/stores/page'
import { useSiteStore } from '@/stores/site'
import { useUserStore } from '@/stores/user'

import { apiErrorMessage } from '@/helpers/apiError'
import { replyPrefill, shareLiveComments } from '@/helpers/commentThreads'
import { avatarColorFor } from '@/helpers/avatarColors'
import { indexText, locateAnchor } from '@/helpers/annotations'
import { loginLocation } from '@/helpers/loginRedirect'
import { takesComments } from '@/helpers/pageFeedback'
import { scrollBehavior } from '@/helpers/motion'

import PageComment from '@/components/PageComment.vue'
import PageCommentEditor from '@/components/PageCommentEditor.vue'

/**
 * The Talk tab: the discussion of one page, for the built-in comments provider.
 *
 * Mounted beside the article rather than under it (`pages/Index.vue`), which is what separates this
 * from every other provider — a wiki page and its talk page are two views of the same thing, as they
 * are on Wikipedia, and a discussion long enough to be worth having is one nobody would reach by
 * scrolling past the article.
 *
 * **The permissions read here are the PAGE ones**, `userStore.pagePermissions`, which the server
 * refreshed for this path. Not `userStore.can()`: that ORs the group-wide list in and answers "may do
 * this somewhere", where every button below has to mean "may do this here" — the endpoint behind each
 * one asks exactly that.
 *
 * **Annotations are looked for in the article as soon as the comments arrive**, and again whenever the
 * page is re-rendered, so that each one's button says whether its passage is still there before
 * anybody clicks it. The article is in the DOM the whole time this view is on screen -- hidden, not
 * removed (`pages/Index.vue`) -- so this is a walk over text that is already there.
 */

const props = defineProps({
  /** The element the article was rendered into, which annotations are looked for in. */
  contentRoot: {
    type: Object,
    default: null
  },
  /**
   * Drawn under the article rather than as a view of its own — a feedback board's idea, whose
   * discussion is read as the continuation of it. Headed with the count, since there is no tab to
   * carry one, and with nothing to annotate from: an idea's comments are not about passages of it.
   */
  inline: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['locate-annotation'])

// COMPOSABLES

const dark = useDark()

// STORES

const pageStore = usePageStore()
const siteStore = useSiteStore()
const userStore = useUserStore()

// ROUTER

const router = useRouter()
const route = useRoute()

// I18N

const { t } = useI18n()

// DATA

const replyEditor = ref(null)
/** The bottom of the view -- the box, or whatever stands in for it. See `startNewComment`. */
const composeEl = ref(null)
const newEditor = ref(null)

const state = reactive({
  loading: false,
  loaded: false,
  /** Which box is in flight: `new`, `reply`, or the id of the comment being saved. */
  busy: '',
  comments: [],
  mentions: [],
  draft: '',
  replyTo: null,
  /** The message being answered, which is marked in the thread while the box is open. */
  replyToId: null,
  replyToName: '',
  replyDraft: '',
  /**
   * The comment being edited, if any.
   *
   * Held here rather than inside the comment, because only this component knows when an edit is
   * over: a save is a request, and a box that closed itself on submit would throw away what was
   * typed the moment one failed.
   */
  editingId: null,
  /** What a guest fills in. Kept here rather than per box, so it survives moving between them. */
  authorName: '',
  authorEmail: '',
  /** The annotation whose note is being edited, held here for the same reason as `editingId`. */
  editingAnnotationId: null,
  /** Whether each annotation's passage is still in the article, by id. See the note above. */
  annotationsFound: {},
  /**
   * The long threads opened out in full, by the id of the comment that starts them (see
   * `shownReplies`). Kept across a reload of the list, so posting does not fold a thread back up,
   * but not across pages.
   */
  expanded: {},
  /** Which threads are listed: `open`, `resolved` or `all`. See `FILTERS`. */
  filter: 'open'
})

const FILTERS = ['open', 'resolved', 'all']

/** Past this many replies a thread opens on its last `REPLIES_KEPT`, with the rest behind a button. */
const REPLIES_FOLDED_PAST = 3
const REPLIES_KEPT = 2

// COMPUTED

const isGuest = computed(() => !userStore.authenticated)

const canWrite = computed(() => userStore.pagePermissions.includes('write:comments'))
const canModerate = computed(() => userStore.pagePermissions.includes('manage:comments'))
/** Whoever reviews the page may resolve and delete what was said about it, without moderating. */
const canReview = computed(() => userStore.pagePermissions.includes('review:pages'))

/**
 * Where signing in to comment comes back to: this discussion. On a Talk tab that takes `#talk`, since
 * opening the tab does not put it in the URL and the page would otherwise reopen on its article.
 */
const loginTo = computed(() =>
  loginLocation(
    props.inline
      ? route.fullPath
      : router.resolve({ path: route.path, query: route.query, hash: '#talk' }).fullPath
  )
)

/**
 * Whether this is an idea that is Completed or Closed, whose discussion is kept and read but closed to
 * new comments -- for everybody but whoever may move the idea (`canSetStatus`, which is `review:pages`
 * or `manage:pages` at the board: the server's own exception, in `api/comments.ts`).
 */
const isSettledIdea = computed(
  () =>
    Boolean(pageStore.feedback) &&
    !takesComments(pageStore.feedback.status) &&
    !pageStore.feedback.canSetStatus
)

/**
 * Whether this page takes new comments: the switch in its own properties dialog, and not a settled
 * idea. What is there is shown either way, and editing or deleting it is not affected.
 */
const isOpen = computed(() => pageStore.allowComments && !isSettledIdea.value)

/**
 * Whether there is anything for the New Comment button beside the view to take the reader to: a box,
 * or for a guest on a wiki that wants an account, the invitation to sign in that stands in for one. Not
 * a page closed to comments, nor a reader the page refuses -- the button would lead to a banner saying no.
 */
const canStartComment = computed(() => isOpen.value && (canWrite.value || isGuest.value))

/**
 * Whether there is anything for the New Annotation button to start. An account is required as well as
 * the right to comment: an annotation is resolved later by whoever posted it, and a guest has no
 * session to be recognized by -- the server refuses one too.
 */
const canStartAnnotation = computed(() => isOpen.value && canWrite.value && !isGuest.value)

/** How many annotations can still be found in the article -- what View All Annotations would show. */
const annotationCount = computed(() => Object.values(state.annotationsFound).filter(Boolean).length)

const bannerClass = computed(() =>
  dark.isActive ? 'bg-grey-9 text-grey-4' : 'bg-grey-2 text-grey-8'
)

/**
 * The comments as threads: each top-level one with its replies under it.
 *
 * Assembled here rather than served nested, because the server answers with them flat and ordered by
 * time — which is what keeps a reply beside the comment it answers however long afterwards it was
 * written, and what makes the one level of depth a property of the view rather than of the data.
 */
const threads = computed(() => {
  const byId = new Map()
  const roots = []
  for (const comment of state.comments) {
    if (comment.parentId) {
      continue
    }
    const thread = { ...comment, replies: [] }
    byId.set(comment.id, thread)
    roots.push(thread)
  }
  for (const comment of state.comments) {
    // -> A reply whose parent is not in this page's list cannot happen (they are deleted together),
    //    but dropping one is better than drawing an orphan under the wrong thread
    byId.get(comment.parentId)?.replies.push(comment)
  }
  // -> Newest discussion first, so what was just said is what is seen; the replies inside a thread
  //    stay in the order they were said, which is the order they are read in
  return roots.reverse()
})

// WATCHERS

// -> After the DOM has caught up, since what is being searched is the article as drawn
watch(
  () => [state.comments, pageStore.render, props.contentRoot],
  () => findAnnotations(),
  { flush: 'post' }
)

// -> The talk of the page in front of the reader, so moving to another one reloads rather than
//    leaving the previous discussion under the new article
watch(
  () => pageStore.id,
  () => {
    state.expanded = {}
    load()
  }
)

// METHODS

/** Whether this reader may edit or delete a given comment. See the note on permissions above. */
function mayModify(comment) {
  if (canModerate.value) {
    return true
  }
  // -> A guest has no session to be recognized by, so "their own" has nothing to mean for them
  return canWrite.value && Boolean(comment.authorId) && comment.authorId === userStore.id
}

/**
 * Whether this reader may resolve, reopen and delete the annotations of a comment: its author, while
 * they may still comment here, and whoever reviews or moderates the page.
 */
function mayResolve(comment) {
  if (canModerate.value || canReview.value) {
    return true
  }
  return canWrite.value && Boolean(comment.authorId) && comment.authorId === userStore.id
}

/** Look for every annotation's passage in the article. See the note at the top. */
function findAnnotations() {
  const annotations = state.comments.flatMap((comment) => comment.annotations ?? [])
  if (!props.contentRoot || annotations.length < 1) {
    state.annotationsFound = {}
    return
  }
  // -> One walk of the article for all of them
  const index = indexText(props.contentRoot)
  state.annotationsFound = Object.fromEntries(
    annotations.map((annotation) => [
      annotation.id,
      Boolean(locateAnchor(index, annotation.anchor))
    ])
  )
}

async function load() {
  if (!pageStore.id || !siteStore.comments.isBuiltIn) {
    return
  }
  state.loading = true
  try {
    const resp = await API_CLIENT.get(`sites/${siteStore.id}/pages/${pageStore.id}/comments`).json()
    state.comments = resp?.comments ?? []
    state.mentions = resp?.mentions ?? []
    state.loaded = true
    // -> The badge on the tab is the count the page came with, and this is the same number after
    //    whatever has happened since -- from the server's own count rather than from the length of
    //    the list, which is capped
    pageStore.commentsCount = resp?.total ?? state.comments.length
  } catch (err) {
    notify({
      type: 'negative',
      message: t('common.comments.loadFailed'),
      caption: apiErrorMessage(err)
    })
  }
  state.loading = false
}

/** A thread about passages of the article, every one of them resolved. A plain comment never is. */
function isResolved(thread) {
  const annotations = thread.annotations ?? []
  return annotations.length > 0 && annotations.every((a) => a.resolvedAt)
}

function passesFilter(thread, filter = state.filter) {
  return filter === 'all' || (filter === 'resolved') === isResolved(thread)
}

/** Whether any thread can be resolved at all, which is when the filter has something to tell apart. */
const hasResolvable = computed(() => threads.value.some((thread) => thread.annotations?.length))

const shownThreads = computed(() =>
  hasResolvable.value ? threads.value.filter((thread) => passesFilter(thread)) : threads.value
)

const filterCounts = computed(() =>
  Object.fromEntries(
    FILTERS.map((f) => [f, threads.value.filter((thread) => passesFilter(thread, f)).length])
  )
)

/**
 * A long thread opens on its latest replies, and a resolved one on what started it alone: it is
 * settled, and what was said in it is a click away.
 */
function shownReplies(thread) {
  if (state.expanded[thread.id]) {
    return thread.replies
  }
  if (isResolved(thread)) {
    return []
  }
  return thread.replies.length <= REPLIES_FOLDED_PAST
    ? thread.replies
    : thread.replies.slice(-REPLIES_KEPT)
}

function hiddenReplyCount(thread) {
  return thread.replies.length - shownReplies(thread).length
}

/**
 * Open out the thread a `#comment-<id>` fragment points into, so that the reply it names exists to be
 * scrolled to -- `pages/Index.vue` looks for it on the same hash change, and keeps looking for a few
 * seconds, so opening it here is enough.
 */
function onHashChange() {
  const id = window.location.hash.slice(1).replace(/^comment-/, '')
  const parentId = state.comments.find((c) => c.id === id)?.parentId
  if (parentId) {
    state.expanded[parentId] = true
  }
}

function startEdit(comment) {
  // -> One box at a time, and never two: a reply box open under a comment that is itself being
  //    edited is two drafts of the same thing on screen
  cancelReply()
  state.editingId = comment.id
}

/**
 * Open the reply box under a thread. Started from a message's Reply, the box opens with that message
 * quoted; the "Write a reply…" field at the foot of the thread opens it empty (`quote: false`), since
 * nothing in particular is being answered there.
 */
function startReply(comment, { quote = true } = {}) {
  state.editingId = null
  // -> A reply always attaches to the thread, so the box opens under it whichever message was
  //    clicked -- but it is addressed to whoever was actually being answered
  state.replyTo = comment.parentId ?? comment.id
  state.replyToName = comment.authorName
  /*
    Started with a mention of whoever is being answered, where they have a handle to be mentioned by
    -- which is also what tells them they were answered. Not of oneself: answering a thread from your
    own comment in it is adding to it, and a mention of you by you notifies nobody.
  */
  state.replyToId = comment.id
  state.replyDraft = quote ? replyPrefill(comment, userStore.id) : ''
  nextTick(() => {
    // -> A ref inside a `v-for` collects into an array, and only one reply box is ever rendered
    const box = Array.isArray(replyEditor.value) ? replyEditor.value[0] : replyEditor.value
    box?.focus()
  })
}

/**
 * Answering an older message of a thread: its first words quoted over the reply, since the reply lands
 * at the bottom of the thread (replies are one level deep), out of sight of what it answers. Not for
 * the latest message, which the reply sits right under, nor for the thread as a whole.
 */
// -> For a message linking to another comment here, to preview it (`PageComment.vue`)
shareLiveComments(() => state.comments)

function cancelReply() {
  state.replyToId = null
  state.replyTo = null
  state.replyToName = ''
  state.replyDraft = ''
}

async function postComment(parentId) {
  const isReply = Boolean(parentId)
  state.busy = isReply ? 'reply' : 'new'
  try {
    await API_CLIENT.post(`sites/${siteStore.id}/pages/${pageStore.id}/comments`, {
      json: {
        content: isReply ? state.replyDraft : state.draft,
        ...(isReply && { parentId }),
        ...(isGuest.value && {
          authorName: state.authorName,
          authorEmail: state.authorEmail
        })
      }
    }).json()
    if (isReply) {
      cancelReply()
    } else {
      state.draft = ''
    }
    notify({ type: 'positive', message: t('common.comments.postSuccess') })
    await load()
  } catch (err) {
    /*
      The message is worth showing in full here rather than reduced to "could not post": what comes
      back is a cooldown with a number of seconds on it, or a spam refusal, and both are things the
      reader can do something about.
    */
    notify({
      type: 'negative',
      message: t('common.comments.postFailed'),
      caption: apiErrorMessage(err),
      timeout: 10000
    })
  }
  state.busy = ''
}

async function saveComment({ id, content }) {
  state.busy = id
  try {
    await API_CLIENT.put(`sites/${siteStore.id}/comments/${id}`, { json: { content } }).json()
    // -> Only once it has actually been saved. A failure leaves the box open with the text still in
    //    it, which is the whole reason this state is up here rather than inside the comment.
    state.editingId = null
    notify({ type: 'positive', message: t('common.comments.updateSuccess') })
    await load()
  } catch (err) {
    notify({
      type: 'negative',
      message: t('common.comments.updateFailed'),
      caption: apiErrorMessage(err)
    })
  }
  state.busy = ''
}

/**
 * Delete a comment, asking first -- and asking what to do with its replies where that is the reader's
 * to decide.
 *
 * Replies stay by default: they are other people's words, so the comment is replaced by a note that
 * it was deleted and the thread goes on under it. Taking the whole thread is a moderator's call
 * (`manage:comments` here), so only a moderator is offered it; an author deleting their own comment
 * is told the replies will stay instead.
 */
function confirmDelete(comment) {
  const hasReplies = state.comments.some((c) => c.parentId === comment.id)
  const offerThread = hasReplies && canModerate.value
  let message = t('common.comments.deleteWarn')
  if (offerThread) {
    message = t('common.comments.deleteWarnModerator')
  } else if (hasReplies) {
    message = t('common.comments.deleteWarnKeepReplies')
  }
  confirm({
    title: t('common.comments.deleteConfirmTitle'),
    icon: 'img:/_assets/icons/fluent-delete-bin.svg',
    message,
    ...(offerThread && {
      options: {
        model: 'comment',
        type: 'radio',
        items: [
          { label: t('common.comments.deleteCommentOnly'), value: 'comment' },
          { label: t('common.comments.deleteWithReplies'), value: 'thread' }
        ]
      }
    }),
    persistent: true,
    cancel: true,
    color: 'negative',
    okLabel: t('common.actions.delete')
  }).onOk(async (choice) => {
    state.busy = comment.id
    try {
      await API_CLIENT.delete(`sites/${siteStore.id}/comments/${comment.id}`, {
        ...(choice === 'thread' && { searchParams: { withReplies: true } })
      }).json()
      notify({ type: 'positive', message: t('common.comments.deleteSuccess') })
      await load()
    } catch (err) {
      notify({
        type: 'negative',
        message: t('common.comments.deleteFailed'),
        caption: apiErrorMessage(err)
      })
    }
    state.busy = ''
  })
}

/**
 * Delete what is left of a thread whose opening comment was already deleted: the replies under its
 * placeholder, and the placeholder with them. Only ever offered to a moderator.
 */
function confirmDeleteThread(comment) {
  confirm({
    title: t('common.comments.deleteThreadTitle'),
    icon: 'img:/_assets/icons/fluent-delete-bin.svg',
    message: t('common.comments.deleteThreadWarn'),
    persistent: true,
    cancel: true,
    color: 'negative',
    okLabel: t('common.actions.delete')
  }).onOk(async () => {
    state.busy = comment.id
    try {
      await API_CLIENT.delete(`sites/${siteStore.id}/comments/${comment.id}`, {
        searchParams: { withReplies: true }
      }).json()
      notify({ type: 'positive', message: t('common.comments.deleteThreadSuccess') })
      await load()
    } catch (err) {
      notify({
        type: 'negative',
        message: t('common.comments.deleteFailed'),
        caption: apiErrorMessage(err)
      })
    }
    state.busy = ''
  })
}

function startAnnotationEdit(annotation) {
  state.editingAnnotationId = annotation.id
}

async function saveAnnotation({ id, note }) {
  state.busy = id
  try {
    await API_CLIENT.put(`sites/${siteStore.id}/annotations/${id}`, { json: { note } }).json()
    // -> Only once saved, as for a comment: a failure leaves the box open with the text in it
    state.editingAnnotationId = null
    await load()
  } catch (err) {
    notify({
      type: 'negative',
      message: t('common.comments.annotationUpdateFailed'),
      caption: apiErrorMessage(err)
    })
  }
  state.busy = ''
}

/** Every passage of the thread resolved, or opened again, together. */
async function resolveThread(thread, resolved) {
  state.busy = thread.id
  try {
    for (const annotation of thread.annotations) {
      if (Boolean(annotation.resolvedAt) !== resolved) {
        await API_CLIENT.put(`sites/${siteStore.id}/annotations/${annotation.id}/resolved`, {
          json: { resolved }
        }).json()
      }
    }
  } catch (err) {
    notify({
      type: 'negative',
      message: t('common.comments.annotationUpdateFailed'),
      caption: apiErrorMessage(err)
    })
  }
  await load()
  state.busy = ''
}

async function resolveAnnotation({ annotation, resolved }) {
  state.busy = annotation.id
  try {
    await API_CLIENT.put(`sites/${siteStore.id}/annotations/${annotation.id}/resolved`, {
      json: { resolved }
    }).json()
    await load()
  } catch (err) {
    notify({
      type: 'negative',
      message: t('common.comments.annotationUpdateFailed'),
      caption: apiErrorMessage(err)
    })
  }
  state.busy = ''
}

/**
 * Whether deleting this annotation takes its comment with it: the last annotation of a comment with
 * no text of its own, which the server then deletes too (`removeAnnotation` in the model). Asked here
 * only to say so before it happens -- the server decides.
 */
function emptiesComment(annotation) {
  const comment = state.comments.find((c) => c.id === annotation.commentId)
  return Boolean(comment) && comment.annotations.length === 1 && comment.content.trim().length < 2
}

function confirmDeleteAnnotation(annotation) {
  confirm({
    title: t('common.comments.annotationDeleteTitle'),
    icon: 'img:/_assets/icons/fluent-delete-bin.svg',
    message: emptiesComment(annotation)
      ? t('common.comments.annotationDeleteLastWarn')
      : t('common.comments.annotationDeleteWarn'),
    persistent: true,
    cancel: true,
    color: 'negative',
    okLabel: t('common.actions.delete')
  }).onOk(async () => {
    state.busy = annotation.id
    try {
      const resp = await API_CLIENT.delete(
        `sites/${siteStore.id}/annotations/${annotation.id}`
      ).json()
      notify({
        type: 'positive',
        message: resp?.commentDeleted
          ? t('common.comments.deleteSuccess')
          : t('common.comments.annotationDeleteSuccess')
      })
      await load()
    } catch (err) {
      notify({
        type: 'negative',
        message: t('common.comments.annotationDeleteFailed'),
        caption: apiErrorMessage(err)
      })
    }
    state.busy = ''
  })
}

/**
 * Brings the box at the bottom into view and puts the caret in it.
 *
 * Scrolled to the middle of the screen rather than left to focus, which would scroll only as far as
 * the textarea's bottom edge -- leaving the Post button and the hint under it below the fold. Focus
 * then holds still so as not to cut the scroll short.
 */
function startNewComment() {
  composeEl.value?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' })
  newEditor.value?.focus({ preventScroll: true })
}

// MOUNTED

onMounted(() => {
  load()
  window.addEventListener('hashchange', onHashChange)
})

onBeforeUnmount(() => {
  window.removeEventListener('hashchange', onHashChange)
})

// EXPOSED

/* -> For the column beside the view (`pages/Index.vue`), which offers New Comment and New
      Annotation from there */
defineExpose({
  canStartComment,
  canStartAnnotation,
  annotationCount,
  startNewComment,
  // -> For a feedback idea's status change, which may have posted a comment from outside this view
  reload: load
})
</script>

<style lang="scss">
/*
  The ink of the whole talk view, stated here because nothing else states it for this column.

  The article beside it gets its colour from `--content-ink` in `_page-contents.scss`, declared on
  `.page-contents` -- a talk page is not page content and is deliberately not styled by that sheet,
  so it would otherwise inherit whatever the shell happens to leave on `<body>`: legible in the light
  theme and dark-on-dark in the dark one. The two values are the same pair the content sheet uses, so
  the article and its discussion read as one column.
*/
.page-talk {
  max-width: 900px;
  margin-inline: auto;
  color: #26292e;

  @at-root .body--dark & {
    color: rgba(255, 255, 255, 0.87);
  }
}

/*
  Under an idea's article rather than a view of its own: set off from the article by a rule and a
  heading, the way a section of the page would be. As wide as the idea it answers, not held to the
  Talk view's measure: the column it sits in is already the page's (`.page-measure`).
*/
.page-talk.is-inline {
  max-width: none;
  margin-top: 32px;
  padding-top: 20px;
  border-top: 1px solid rgba(0, 0, 0, 0.1);

  @at-root .body--dark & {
    border-top-color: rgba(255, 255, 255, 0.12);
  }
}

.page-talk-inline-title {
  display: flex;
  align-items: center;
  margin-bottom: 16px;
  font-size: 1.1rem;
  font-weight: 500;
}

.page-talk-inline-count {
  margin-inline-start: 8px;
  padding: 0 8px;
  border-radius: 10px;
  font-size: 0.75rem;
  line-height: 1.6;
  background-color: rgba(0, 0, 0, 0.08);

  @at-root .body--dark & {
    background-color: rgba(255, 255, 255, 0.12);
  }
}

/* -> Cards now, so threads are told apart by the space between them rather than by a rule */
/* -> A thread is one card: what started it, its replies, the box answering it */
.page-talk-thread {
  border: 1px solid #e9ecef;
  border-radius: 8px;
  background-color: #fff;

  @at-root .body--dark & {
    border-color: rgba(255, 255, 255, 0.08);
    background-color: $dark-2;
  }
}

.page-talk-thread + .page-talk-thread {
  margin-top: 10px;
}

/* -> The replies folded out of a long thread, a line over the latest ones (`shownReplies`) */
.page-talk-earlier {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 4px 12px 4px 46px;
  border: 0;
  background: none;
  color: $primary;
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  text-align: start;
  cursor: pointer;

  &:hover {
    background-color: #f8f9fa;
  }

  @at-root .body--dark & {
    border-top-color: rgba(255, 255, 255, 0.06);

    &:hover {
      background-color: rgba(255, 255, 255, 0.04);
    }
  }
}

/* -> The filter over the threads, the margin's own (`PageAnnotationsLayer.vue`): a segmented control */
.page-talk-filter {
  display: inline-flex;
  gap: 2px;
  margin-bottom: 10px;
  padding: 3px;
  border-radius: 8px;
  background-color: #f1f3f5;

  @at-root .body--dark & {
    background-color: rgba(255, 255, 255, 0.06);
  }
}

.page-talk-filter-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #495057;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  transition: background-color 0.15s var(--ease-standard);

  &:not(.is-active):hover {
    background-color: rgb(0 0 0 / 0.05);
  }

  &:not(.is-active):active {
    background-color: rgb(0 0 0 / 0.09);
  }

  &.is-active {
    background-color: #fff;
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.08);
    color: #212529;
    font-weight: 500;
  }

  @at-root .body--dark & {
    color: rgba(255, 255, 255, 0.7);

    &:not(.is-active):hover {
      background-color: rgba(255, 255, 255, 0.08);
      color: #fff;
    }

    &:not(.is-active):active {
      background-color: rgba(255, 255, 255, 0.14);
    }

    &.is-active {
      background-color: rgba(255, 255, 255, 0.12);
      color: #fff;
    }
  }
}

.page-talk-filter-count {
  color: #868e96;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.page-talk-filter-empty {
  padding: 8px 2px 16px;
  color: #868e96;
  font-size: 13px;
}

/* -> The message being answered, while the box is open: a bar down its side, as a quote has */
.page-comment.is-reply-target {
  box-shadow: inset 3px 0 0 $primary;
  background-color: rgb(34 139 230 / 0.05);
}

/* -> Inside the card, under the last reply, where the answer will land */
.page-talk-reply {
  padding: 8px 12px 10px;
  border-top: 1px solid #f1f3f5;

  @at-root .body--dark & {
    border-top-color: rgba(255, 255, 255, 0.06);
  }
}

/* -> "Write a reply…" at the foot of an open thread, Confluence's: a quiet field that opens the box */
.page-talk-reply-pill {
  display: flex;
  align-items: center;
  gap: 8px;
  width: calc(100% - 24px);
  margin: 4px 12px 10px;
  padding: 5px 10px 5px 6px;
  border: 1px solid #e9ecef;
  border-radius: 16px;
  background-color: #f8f9fa;
  color: #868e96;
  font: inherit;
  font-size: 13px;
  text-align: start;
  cursor: text;

  &:hover {
    border-color: #ced4da;
    background-color: #fff;
  }

  &:active {
    background-color: #f1f3f5;
  }

  @at-root .body--dark & {
    border-color: rgba(255, 255, 255, 0.1);
    background-color: rgba(255, 255, 255, 0.04);
    color: rgba(255, 255, 255, 0.5);

    &:hover {
      border-color: rgba(255, 255, 255, 0.22);
      background-color: rgba(255, 255, 255, 0.09);
      color: rgba(255, 255, 255, 0.8);
    }

    &:active {
      background-color: rgba(255, 255, 255, 0.14);
    }
  }
}
</style>
