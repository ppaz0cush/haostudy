import { createRoute } from '@hono/zod-openapi';
import { answers, createRouter } from '../http/router';
import { getOverview } from './overview';
import { overviewSchema } from './schema';

export const overviewRoutes = createRouter().openapi(
  createRoute({
    method: 'get',
    path: '/overview',
    tags: ['Overview and search'],
    summary: 'Start here: what there is and how it is organized',
    description:
      'The meaning of the words, how much there is, all topics with how well the user knows them, his fields, folders and table views, and all kinds of line',
    responses: answers(overviewSchema, 'The overview'),
  }),
  async (c) => c.json(await getOverview(c.env.DB), 200),
);
