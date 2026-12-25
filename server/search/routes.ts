import { createRoute } from '@hono/zod-openapi';
import { answers, createRouter } from '../http/router';
import { foundPageSchema, searchQuery } from './schema';
import { search } from './search';

export const searchRoutes = createRouter().openapi(
  createRoute({
    method: 'get',
    path: '/search',
    tags: ['Overview and search'],
    summary: 'Search everything',
    description:
      'Looks through titles, descriptions, notes, complete texts and the text in drawings. What has the words in its title comes first. Always search before you create something, so that the user does not get it twice',
    request: { query: searchQuery },
    responses: answers(foundPageSchema, 'One page of what was found'),
  }),
  async (c) => c.json(await search(c.env.DB, c.req.valid('query')), 200),
);
