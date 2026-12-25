import { createRoute } from '@hono/zod-openapi';
import { answers, createRouter } from '../http/router';
import { getGraph } from './graph';
import { graphQuery, graphSchema } from './schema';

export const graphRoutes = createRouter().openapi(
  createRoute({
    method: 'get',
    path: '/graph',
    tags: ['Connections'],
    summary: 'Explore what is around a concept or question',
    description:
      'Follows connections step by step, whatever board they are on. Use it to understand how something belongs together before you explain or extend it',
    request: { query: graphQuery },
    responses: answers(graphSchema, 'The concepts nearby and what connects them'),
  }),
  async (c) => c.json(await getGraph(c.env.DB, c.req.valid('query')), 200),
);
