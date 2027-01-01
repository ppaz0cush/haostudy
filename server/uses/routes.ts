import { createRoute, z } from '@hono/zod-openapi';
import { CONTENT_TABLES, positionSchema, type Leads } from '@/contract';
import { ApiError } from '../http/errors';
import { answers, body, createRouter, described, sendJson } from '../http/router';
import { isCurrent, requireWorkspace } from '../workspaces/workspaces';
import { findParts, findWritten } from './places';
import { readLeads } from './uses';

const tags = ['Synchronization'];
const params = z.object({
  id: z.string().meta({ description: 'The id of a workspace, see `GET /workspace`' }),
});

/** All of this is about the present data. */
async function requireCurrent(db: D1Database, id: string): Promise<void> {
  if (!isCurrent(await requireWorkspace(db, id))) {
    throw new ApiError('workspace_replaced', 'All data was replaced since then');
  }
}

/** Where concepts are used. Only the app asks this, which has everything else in memory. */
export const usesRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/workspaces/{id}/uses',
      tags,
      summary: 'To which concepts the texts and drawings lead',
      request: {
        params,
        query: z.object({
          revision: z.coerce.number().int().min(0).optional(),
          head: positionSchema.shape.head.optional(),
        }),
      },
      responses: answers(
        described<Leads>('What each text and each drawing leads to'),
        'Those that were stored since this position, or all of them when there is none or nobody knows it any more',
      ),
    }),
    async (c) => {
      await requireCurrent(c.env.DB, c.req.valid('param').id);
      const { revision, head } = c.req.valid('query');
      const since = revision !== undefined && head !== undefined ? { revision, head } : null;
      return sendJson(c, await readLeads(c.env.DB, since));
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/workspaces/{id}/uses/parts',
      tags,
      summary: 'Where exactly texts and drawings lead to a concept',
      request: {
        params,
        body: body(
          z.object({
            places: z
              .array(
                z.object({ table: z.enum(CONTENT_TABLES), id: z.string(), conceptId: z.string() }),
              )
              .max(5000),
          }),
        ),
      },
      responses: answers(
        z.object({ parts: z.array(z.string().nullable()) }),
        'For each of them the first block or the first thing on the drawing, in the same order, or null',
      ),
    }),
    async (c) => {
      await requireCurrent(c.env.DB, c.req.valid('param').id);
      return c.json({ parts: await findParts(c.env.DB, c.req.valid('json').places) }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/workspaces/{id}/uses/texts',
      tags,
      summary: 'Which texts have something besides drawings',
      request: {
        params,
        body: body(z.object({ documentIds: z.array(z.string()).max(20_000) })),
      },
      responses: answers(z.object({ written: z.array(z.string()) }), 'Their ids'),
    }),
    async (c) => {
      await requireCurrent(c.env.DB, c.req.valid('param').id);
      const { documentIds } = c.req.valid('json');
      return c.json({ written: await findWritten(c.env.DB, documentIds) }, 200);
    },
  );
