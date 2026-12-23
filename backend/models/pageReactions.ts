import { and, asc, eq } from 'drizzle-orm'
import { pageReactions as reactionsTable, users as usersTable } from '../db/schema.ts'
import { COMMENT_REACTIONS } from './comments.ts'
import type { CommentReaction } from './comments.ts'

/**
 * Reactions to a page, in the emoji a comment takes. One row per person and emoji, so adding the same
 * one twice is one reaction and taking back one that is not there changes nothing.
 */
class PageReactions {
  /** The page's reactions in `COMMENT_REACTIONS` order, none for an emoji nobody used. */
  async forPage(pageId: string): Promise<CommentReaction[]> {
    const rows = await WIKI.db
      .select({
        emoji: reactionsTable.emoji,
        userId: reactionsTable.userId,
        name: usersTable.name
      })
      .from(reactionsTable)
      .innerJoin(usersTable, eq(usersTable.id, reactionsTable.userId))
      .where(eq(reactionsTable.pageId, pageId))
      .orderBy(asc(reactionsTable.createdAt))
    const byEmoji = new Map<string, CommentReaction>()
    for (const row of rows) {
      const entry = byEmoji.get(row.emoji) ?? { emoji: row.emoji, users: [] }
      entry.users.push({ id: row.userId, name: row.name })
      byEmoji.set(row.emoji, entry)
    }
    const order = (emoji: string) => COMMENT_REACTIONS.indexOf(emoji as any)
    return [...byEmoji.values()].sort((a, b) => order(a.emoji) - order(b.emoji))
  }

  /** Add or take back one person's reaction. Returns the page's reactions as they now stand. */
  async set(
    pageId: string,
    userId: string,
    emoji: string,
    active: boolean
  ): Promise<CommentReaction[]> {
    if (!COMMENT_REACTIONS.includes(emoji as any)) {
      throw new Error('ERR_INVALID_REACTION')
    }
    if (active) {
      await WIKI.db
        .insert(reactionsTable)
        .values({ pageId, userId, emoji })
        .onConflictDoNothing()
    } else {
      await WIKI.db
        .delete(reactionsTable)
        .where(
          and(
            eq(reactionsTable.pageId, pageId),
            eq(reactionsTable.userId, userId),
            eq(reactionsTable.emoji, emoji)
          )
        )
    }
    return this.forPage(pageId)
  }
}

export const pageReactions = new PageReactions()
