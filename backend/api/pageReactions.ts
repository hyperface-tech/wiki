import { COMMENT_REACTIONS } from '../models/comments.ts'
import { actorFrom, mayOnPage, unlockedFor, unpublishedFor, userRequired } from './pages.ts'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Page } from '../models/pages.ts'

const pageParams = {
  type: 'object',
  properties: {
    siteId: { type: 'string', format: 'uuid' },
    pageId: { type: 'string', format: 'uuid' }
  },
  required: ['siteId', 'pageId']
}

const reactionsResponse = {
  description: 'Every reaction on the page as it now stands',
  type: 'array',
  items: { $ref: 'CommentReaction#' }
}

/** The page, if the caller may read it: one they may not is answered as though it were not there. */
async function loadReadable(
  req: FastifyRequest<{ Params: { siteId: string; pageId: string } }>,
  reply: FastifyReply
): Promise<Page | null> {
  const page = await WIKI.models.pages.getPage({
    siteId: req.params.siteId,
    id: req.params.pageId,
    unpublished: unpublishedFor(req),
    unlocked: (target) => unlockedFor(req, target)
  })
  if (!page || !mayOnPage(req, 'read:pages', page)) {
    reply.notFound('This page does not exist.')
    return null
  }
  return page
}

/**
 * Page Reactions API Routes
 *
 * The emoji under a page, in the set a comment takes. No route-level `permissions`: the test is
 * `read:pages` on the page, a page rule the hook in `index.ts` cannot see. Reacting needs an account,
 * since a guest has nothing to be counted once by or to take a reaction back with.
 */
async function routes(app: FastifyInstance) {
  app.get<{ Params: { siteId: string; pageId: string } }>(
    '/sites/:siteId/pages/:pageId/reactions',
    {
      config: { scope: 'pages' },
      schema: {
        summary: 'List the reactions to a page',
        description: 'Needs `read:pages` on the page.',
        tags: ['Pages'],
        params: pageParams,
        response: { 200: reactionsResponse }
      }
    },
    async (req, reply) => {
      const page = await loadReadable(req, reply)
      return page ? WIKI.models.pageReactions.forPage(page.id) : reply
    }
  )

  app.put<{
    Params: { siteId: string; pageId: string }
    Body: { emoji: string; active: boolean }
  }>(
    '/sites/:siteId/pages/:pageId/reactions',
    {
      config: { scope: 'pages' },
      schema: {
        summary: 'React to a page',
        description:
          'Adds the caller’s reaction with one emoji, or takes it back. Each person counts once per emoji, and doing either twice changes nothing.\n\nNeeds a logged in user who may read the page.',
        tags: ['Pages'],
        params: pageParams,
        body: {
          type: 'object',
          required: ['emoji', 'active'],
          properties: {
            emoji: { type: 'string', enum: [...COMMENT_REACTIONS] },
            active: { type: 'boolean' }
          }
        },
        response: { 200: reactionsResponse }
      }
    },
    async (req, reply) => {
      const actor = actorFrom(req)
      if (!actor) {
        return reply.unauthorized(userRequired(req, 'Reacting to a page'))
      }
      const page = await loadReadable(req, reply)
      if (!page) {
        return reply
      }
      return WIKI.models.pageReactions.set(page.id, actor.id, req.body.emoji, req.body.active)
    }
  )
}

export default routes
