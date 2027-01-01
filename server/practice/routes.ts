import { createRoute } from '@hono/zod-openapi';
import { changeHeaders, creationHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { idParam } from '../http/schemas';
import { deletionSchema } from '../shared/deletion';
import { addResult, changeResult, listResults, removeResult } from './results';
import {
  newResultSchema,
  resultChangeSchema,
  resultPageSchema,
  resultQuery,
  resultSchema,
} from './schema';

const tags = ['Practice'];
const params = idParam('concept', 'cpt_rebalancing');
const ofResult = idParam('result', 'res_01');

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
        'Only when the user has practiced the concept and said how well he knew it. It counts as practiced now, unless you say when it was',
      request: { params, headers: creationHeaders, body: body(newResultSchema) },
      responses: answers(resultSchema, 'The new result'),
    }),
    async (c) => {
      const given = c.req.valid('json');
      const editor = await editorOf(c, given);
      return c.json(withVersion(c, await addResult(editor, c.req.valid('param').id, given)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/results/{id}',
      tags,
      summary: 'Correct a result',
      description:
        'How well he knew it, or when that was. Only the last result of a concept, because the next one began from what it said',
      request: { params: ofResult, headers: changeHeaders, body: body(resultChangeSchema) },
      responses: answers(resultSchema, 'The result as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(
        withVersion(c, await changeResult(editor, c.req.valid('param').id, change)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/results/{id}',
      tags,
      summary: 'Take a result back',
      description: 'As if he had not practiced it that time. The concept has the one before then',
      request: { params: ofResult, headers: changeHeaders },
      responses: answers(deletionSchema, 'What was deleted, and what has changed'),
    }),
    async (c) => c.json(await removeResult(await editorOf(c), c.req.valid('param').id), 200),
  );
