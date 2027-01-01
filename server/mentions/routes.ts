import { createRoute } from '@hono/zod-openapi';
import { answers, createRouter } from '../http/router';
import { findMentions } from './mentions';
import { mentionPageSchema, mentionQuery } from './schema';

export const mentionRoutes = createRouter().openapi(
  createRoute({
    method: 'get',
    path: '/mentions',
    tags: ['Overview and search'],
    summary: 'Find the pages that lead to a concept',
    description:
      'Concepts whose page has a link to `/concepts/<id>`, or a drawing in which something leads to it. Ask before you delete something: the links stay, and lead nowhere. A link inside of a text is no line, see GET /graph for those',
    request: { query: mentionQuery },
    responses: answers(mentionPageSchema, 'One page of what links to it'),
  }),
  async (c) => c.json(await findMentions(c.env.DB, c.req.valid('query')), 200),
);
