import { createRoute, z } from '@hono/zod-openapi';
import { answers, createRouter } from '../http/router';
import { pageQuery } from '../http/schemas';
import { listPage } from '../shared/pages';
import { toView, viewPageSchema } from './schema';

export const viewRoutes = createRouter().openapi(
  createRoute({
    method: 'get',
    path: '/views',
    tags: ['Overview and search'],
    summary: 'List saved views',
    description:
      'The selections that the user looks at often. They tell what "my weak questions" and the like mean to the user',
    request: { query: z.strictObject(pageQuery) },
    responses: answers(viewPageSchema, 'One page of views, in the order of the user'),
  }),
  async (c) =>
    c.json(
      await listPage(c.env.DB, {
        ...c.req.valid('query'),
        table: 'savedViews',
        order: 't.scope, t.sort_order, t.id',
        convert: toView,
      }),
      200,
    ),
);
