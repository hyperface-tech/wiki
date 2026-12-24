import { fromList } from '../recipients.ts'
import { snapshotOf } from '../snapshot.ts'
import type { NotificationCategory } from '../types.ts'

/**
 * Somebody linked to a comment the recipient wrote, from a comment of their own.
 *
 * The authors of the comments linked to, read out of the text by the request that posted it; on an
 * edit, only a link the comment did not already contain counts. The recipient still needs
 * `read:comments` on the page of the comment that links, which is where the entry leads.
 */
export const commentLinked: NotificationCategory = {
  key: 'commentLinked',
  section: 'discussions',
  events: ['comment:new', 'comment:edit'],
  scope: 'site',
  origins: ['user'],
  defaults: { inApp: true, email: false },
  priority: 35,
  appliesTo: (event) => (event.data.linkedAuthorIds ?? []).length > 0,
  recipients: (event, after) => fromList(event.data.linkedAuthorIds ?? [], after),
  access: 'read:comments',
  groupKey: (event) => `linked:${event.data.commentId}`,
  entry: (event) => ({
    variant: event.kind === 'comment:edit' ? 'edited' : 'new',
    pageId: event.data.page!.id,
    commentId: event.data.commentId ?? null,
    data: snapshotOf(event)
  })
}
