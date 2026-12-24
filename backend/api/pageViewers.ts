import { actorFrom, mayOnPage, unlockedFor, unpublishedFor, userRequired } from './pages.ts'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Page } from '../models/pages.ts'

/** A reader counts as present for this long after their last heartbeat. */
const PRESENCE_TTL_MS = 45_000

// ponytail: in memory, so each instance of an HA set only sees the readers it serves; share through
// the database or pubsub when the wiki runs on more than one instance.
const viewing = new Map<string, Map<string, number>>()

const pageParams = {
  type: 'object',
  properties: {
    siteId: { type: 'string', format: 'uuid' },
    pageId: { type: 'string', format: 'uuid' }
  },
  required: ['siteId', 'pageId']
}

const viewersResponse = {
  description: 'Everyone reading the page right now',
  type: 'array',
  items: {
    type: 'object',
    properties: {
      id: { type: 'string', format: 'uuid' },
      name: { type: 'string' },
      hasAvatar: { type: 'boolean' }
    }
  }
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

/** Who is present on the page, dropping everyone whose last heartbeat is older than the window. */
async function presentOn(pageId: string) {
  const readers = viewing.get(pageId)
  if (!readers) {
    return []
  }
  const cutoff = Date.now() - PRESENCE_TTL_MS
  const ids: string[] = []
  for (const [userId, seenAt] of readers) {
    if (seenAt < cutoff) {
      readers.delete(userId)
    } else {
      ids.push(userId)
    }
  }
  if (readers.size < 1) {
    viewing.delete(pageId)
  }
  const people = await Promise.all(ids.map((id) => WIKI.models.users.getById(id)))
  return people
    .filter((u) => u != null)
    .map((u) => ({ id: u.id, name: u.name, hasAvatar: u.hasAvatar }))
}

/**
 * Page Viewers API Routes
 *
 * Who is reading a page at the moment, as Confluence shows it. A reader's browser beats on the page
 * every few seconds and is present until it stops. No route-level `permissions`: the test is
 * `read:pages` on the page, a page rule the hook in `index.ts` cannot see. Only signed-in readers
 * are counted, since a guest has no name to show.
 */
async function routes(app: FastifyInstance) {
  app.post<{ Params: { siteId: string; pageId: string } }>(
    '/sites/:siteId/pages/:pageId/viewing',
    {
      config: { scope: 'pages' },
      schema: {
        summary: 'Report that the caller is reading a page',
        description:
          'Marks the caller as present for the next 45 seconds and answers with everyone present, themselves included.\n\nNeeds a logged in user who may read the page.',
        tags: ['Pages'],
        params: pageParams,
        response: { 200: viewersResponse }
      }
    },
    async (req, reply) => {
      const actor = actorFrom(req)
      if (!actor) {
        return reply.unauthorized(userRequired(req, 'Showing who is reading a page'))
      }
      const page = await loadReadable(req, reply)
      if (!page) {
        return reply
      }
      const readers = viewing.get(page.id) ?? new Map<string, number>()
      readers.set(actor.id, Date.now())
      viewing.set(page.id, readers)
      return presentOn(page.id)
    }
  )
}

export default routes
