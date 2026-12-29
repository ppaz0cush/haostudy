import { createRoute } from '@hono/zod-openapi';
import { answers, createRouter } from '../http/router';
import { findMentions } from './mentions';
import { mentionPageSchema, mentionQuery } from './schema';

export const mentionRoutes = createRouter().openapi(
  createRoute({
    method: 'get',
    path: '/mentions',
    tags: ['Overview and search'],
    summary: 'Find the texts and boards that link to a concept or question',
    description:
      'Concepts whose text, and questions whose answer has a link to `/concepts/<id>` or `/questions/<id>`, questions first, and then the boards on which a shape leads to it. Ask before you delete something: the links stay, and lead nowhere. A link inside of a text is no connection, see GET /graph for those',
    request: { query: mentionQuery },
    responses: answers(mentionPageSchema, 'One page of what links to it'),
  }),
  async (c) => c.json(await findMentions(c.env.DB, c.req.valid('query')), 200),
);
