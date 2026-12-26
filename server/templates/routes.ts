import { createRoute, z } from '@hono/zod-openapi';
import { answers, createRouter } from '../http/router';
import { pageQuery } from '../http/schemas';
import { templatePageSchema } from './schema';
import { listTemplates } from './templates';

export const templateRoutes = createRouter().openapi(
  createRoute({
    method: 'get',
    path: '/templates',
    tags: ['Templates'],
    summary: 'List templates',
    description:
      'All templates with their headings, in the order that the user has given them. When you write a new text for the user, choose the one that fits and keep its headings, their order and their level',
    request: { query: z.strictObject(pageQuery) },
    responses: answers(templatePageSchema, 'One page of templates'),
  }),
  async (c) => c.json(await listTemplates(c.env.DB, c.req.valid('query')), 200),
);
