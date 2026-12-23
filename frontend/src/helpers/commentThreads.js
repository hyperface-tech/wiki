import { onBeforeUnmount, onMounted, reactive, shallowReactive, watch } from 'vue'

/**
 * What a comment can be reacted with and what a thread can be labelled as. The server holds the same
 * two lists (`COMMENT_REACTIONS` and `COMMENT_LABELS` in `backend/models/comments.ts`) and refuses
 * anything else, so the two have to change together.
 */
export const COMMENT_REACTIONS = [
  '👍',
  '❤️',
  '🎉',
  '👏',
  '😄',
  '😮',
  '👀',
  '👎',
  '😂',
  '😢',
  '🙏',
  '🔥',
  '🚀',
  '✅',
  '❌',
  '💯',
  '🤔',
  '💡',
  '🙌',
  '💪',
  '⭐',
  '✨',
  '🎯',
  '🏆',
  '🐛',
  '⚠️',
  '🚧',
  '🛠️',
  '🔍',
  '📌',
  '📝',
  '📈',
  '🚢',
  '⏳',
  '🤝',
  '👌',
  '❓',
  '❗',
  '☕'
]

/** Each label with the colour its chip is drawn in. Named `common.comments.label.<key>`. */
export const COMMENT_LABELS = [
  { key: 'question', color: '#1e88e5' },
  { key: 'bug', color: '#e53935' },
  { key: 'idea', color: '#00acc1' },
  { key: 'decision', color: '#43a047' },
  { key: 'todo', color: '#fb8c00' }
]

export function labelColor(key) {
  return COMMENT_LABELS.find((label) => label.key === key)?.color ?? '#757575'
}

/**
 * What a reply starts with: the message being answered, quoted, its own quotes left out so a reply to
 * a reply does not nest them, then a mention of its author where they have a handle and are not the
 * one answering (a mention of yourself notifies nobody).
 */
export function replyPrefill(comment, selfId) {
  const words = (comment.content || comment.annotations?.[0]?.note || '')
    .split('\n')
    .filter((line) => !line.startsWith('>'))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
  const snippet = words.length > 140 ? `${words.slice(0, 140)}…` : words
  const quote = snippet ? `> **${comment.authorName}:** ${snippet}\n\n` : ''
  const mention = comment.authorHandle && comment.authorId !== selfId
  return quote + (mention ? `@${comment.authorHandle} ` : '')
}

/** What was actually written: the text without the quoted lines and a mention standing alone. */
export function ownText(markdown) {
  return (
    (markdown ?? '')
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('>'))
      // -> A line break (`\` at a line's end) is not something written either
      .map((line) => line.replace(/\\\s*$/, ''))
      .join('\n')
      .trim()
      .replace(/^@[A-Za-z0-9_-]+$/, '')
  )
}

/** How long a fetched preview is trusted before it is asked for again. */
const PREVIEW_TTL = 30_000

/** Previews by comment id: `{ at, promise }`. See `fetchCommentPreview`. */
const previews = new Map()

/**
 * Who wrote a comment, when, the start of it and the page it is on, from `…/comments/:id/preview`:
 * for a comment on ANOTHER page, which nothing here holds live. Kept for half a minute, so a card and
 * a hover asking together make one request, and an edit over there shows soon after. Null for one
 * the reader may not see, or that is gone.
 *
 * @returns {Promise<object|null>}
 */
export function fetchCommentPreview(siteId, id) {
  const cached = previews.get(id)
  if (cached && Date.now() - cached.at < PREVIEW_TTL) {
    return cached.promise
  }
  const promise = API_CLIENT.get(`sites/${siteId}/comments/${id}/preview`)
    .json()
    .then((resp) => (resp?.id ? resp : null))
    .catch(() => null)
  previews.set(id, { at: Date.now(), promise })
  return promise
}

/**
 * The page's comments as each view holding them has them, with when each list last changed: see
 * `shareLiveComments`.
 */
const liveSources = shallowReactive(new Map())

/**
 * Offer this view's comments to whatever previews a link to one -- the Talk sidebar and the margin
 * each hold the page's discussion, which a fetched copy is not. Call from `setup`; the view stops
 * offering them when it unmounts.
 *
 * The two load separately, so one can be behind the other: an edit made in the sidebar is not in the
 * margin's list until the margin loads again. The list that changed last is the one believed.
 *
 * @param {() => object[]} getComments Reads the view's reactive list
 */
export function shareLiveComments(getComments) {
  watch(getComments, () => liveSources.set(getComments, Date.now()))
  onMounted(() => liveSources.set(getComments, Date.now()))
  onBeforeUnmount(() => liveSources.delete(getComments))
}

/** Whether any view on this page holds its comments, so that one missing from them is gone. */
export function hasLiveComments() {
  return liveSources.size > 0
}

/** A comment on this page as the freshest view has it, or null. Reactive inside a computed. */
export function liveComment(id) {
  let freshest = null
  let at = -1
  for (const [getComments, changedAt] of liveSources) {
    if (changedAt > at) {
      freshest = getComments
      at = changedAt
    }
  }
  return freshest?.().find((comment) => comment.id === id) ?? null
}

/**
 * The labels just saved, by comment id. A thread's chips and its tag button are two copies of
 * `PageCommentLabels.vue`, and the comment they are handed is a plain copy made for the list -- so a
 * change in one is told to the other through here, until the list is loaded again and carries it.
 */
export const savedLabels = reactive({})
