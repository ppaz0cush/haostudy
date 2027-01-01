import { createRoute } from '@hono/zod-openapi';
import { creationHeaders, editorOf } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { idParam } from '../http/schemas';
import { addResult, listResults } from './results';
import { newResultSchema, resultPageSchema, resultQuery, resultSchema } from './schema';

const tags = ['Practice'];
const params = idParam('concept', 'cpt_rebalancing');

/** Past results are never changed here: they say what the user knew then. He corrects them in the app. */
export const practiceRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/concepts/{id}/results',
      tags,
      summary: 'List the results of a concept',
      description: 'Every time that the user has practiced it, the latest first',
      request: { params, query: resultQuery },
      responses: answers(resultPageSchema, 'One page of results'),
    }),
    async (c) =>
      c.json(await listResults(c.env.DB, c.req.valid('param').id, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/concepts/{id}/results',
      tags,
      summary: 'Record a result',
      description:
        'Only when the user has just practiced the concept and said how well he knew it. It counts as practiced now',
      request: { params, headers: creationHeaders, body: body(newResultSchema) },
      responses: answers(resultSchema, 'The new result'),
    }),
    async (c) => {
      const given = c.req.valid('json');
      const editor = await editorOf(c, given);
      return c.json(await addResult(editor, c.req.valid('param').id, given.rating), 200);
    },
  );
