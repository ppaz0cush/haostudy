import { createRoute, z } from '@hono/zod-openapi';
import type { SharedConcepts } from '@/contract';
import { isPageLink } from '@/domain';
import { requireBrowser } from '../auth/access';
import { ApiError } from '../http/errors';
import { answers, createRouter, described } from '../http/router';
import { notFound } from '../shared/references';
import { publicAddress } from './address';
import { makePrivate, makePublic } from './links';

const tags = ['Sharing'];
const params = z.object({ id: z.string() });
const done = z.object({ done: z.literal(true) });

/** For the user himself, in the app. Only he decides what others can read, no AI and no program. */
export const sharingRoutes = createRouter();
sharingRoutes.use('/sharing', requireBrowser);
sharingRoutes.use('/sharing/*', requireBrowser);
sharingRoutes
  .openapi(
    createRoute({
      method: 'get',
      path: '/sharing',
      tags,
      summary: 'The concepts that everybody can read who has the link, and the address for that',
      responses: answers(described<SharedConcepts>('The address and the ids'), 'In any order'),
    }),
    async (c) => {
      const { results } = await c.env.DB.prepare(
        `SELECT l.target_id AS id FROM public_links l JOIN workspaces w ON w.id = l.workspace_id
         WHERE l.kind = 'concept' AND w.status = 'current'`,
      ).all<{ id: string }>();
      const address = publicAddress(c.env, c.req.url);
      return c.json({ address, conceptIds: results.map(({ id }) => id) }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'put',
      path: '/sharing/{id}',
      tags,
      summary: 'Lets everybody read the page of this concept who has its link',
      request: { params },
      responses: answers(done, 'It is public, also when it was before'),
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const { DB } = c.env;
      const workspaceId = await DB.prepare(
        `SELECT c.workspace_id AS id FROM workspaces w CROSS JOIN concepts c ON c.workspace_id = w.id AND c.id = ?1
         WHERE w.status = 'current'`,
      )
        .bind(id)
        .first<string>('id');
      if (!workspaceId) throw notFound('concepts', id);
      // Nobody can be found behind a link that is written in another way (`readAddress` in send.ts).
      if (!isPageLink(id)) throw new ApiError('refused', 'The id of this concept cannot be a link');
      await makePublic(DB, { link: id, kind: 'concept', id, workspaceId }).run();
      return c.json({ done: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/sharing/{id}',
      tags,
      summary: 'Ends that. Its link leads nowhere from now on',
      request: { params },
      responses: answers(done, 'It is private, also when it was before'),
    }),
    async (c) => {
      await makePrivate(c.env.DB, 'concept', c.req.valid('param').id).run();
      return c.json({ done: true as const }, 200);
    },
  );
