import { createRoute, z } from '@hono/zod-openapi';
import { changeHeaders, creationHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { idParam, pageQuery } from '../http/schemas';
import { deletionSchema } from '../shared/deletion';
import { addLineKind, changeLineKind, getLineKind, listLineKinds, removeLineKind } from './kinds';
import { addLine, changeLine, getLine, listLines, removeLine } from './lines';
import {
  lineChangeSchema,
  lineKindChangeSchema,
  lineKindDetailSchema,
  lineKindPageSchema,
  lineKindSchema,
  linePageSchema,
  lineQuery,
  lineSchema,
  newLineKindSchema,
  newLineSchema,
} from './schema';

const tags = ['Lines'];
const params = idParam('line', 'rel_01');
const kindParams = idParam('kind of line', 'rlt_uses');

export const lineRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/lines',
      tags,
      summary: 'List lines',
      description:
        'The newest first. For the surroundings of a concept over several steps, use GET /graph',
      request: { query: lineQuery },
      responses: answers(linePageSchema, 'One page of lines'),
    }),
    async (c) => c.json(await listLines(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/lines',
      tags,
      summary: 'Make a line',
      description:
        'Between two concepts that exist. Every knowledge graph that has both shows it. When there is one already that says the same, that is the answer: words or a note are added if it has none, and never replaced',
      request: { headers: creationHeaders, body: body(newLineSchema) },
      responses: answers(lineSchema, 'The line'),
    }),
    async (c) => {
      const draft = c.req.valid('json');
      return c.json(withVersion(c, await addLine(await editorOf(c, draft), draft)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/lines/{id}',
      tags,
      summary: 'Read a line',
      description: 'GET /concepts/{id} returns all lines of a concept in one answer',
      request: { params },
      responses: answers(lineSchema, 'The line'),
    }),
    async (c) => c.json(withVersion(c, await getLine(c.env.DB, c.req.valid('param').id)), 200),
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/lines/{id}',
      tags,
      summary: 'Change a line',
      description:
        'Only the fields that you send change. When another line between the two says the same afterwards, both become that one, and the answer is the one that remains',
      request: { params, headers: changeHeaders, body: body(lineChangeSchema) },
      responses: answers(lineSchema, 'The line as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(withVersion(c, await changeLine(editor, c.req.valid('param').id, change)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/lines/{id}',
      tags,
      summary: 'Delete a line',
      description: 'It is gone in every graph. Both concepts stay',
      request: { params, headers: changeHeaders },
      responses: answers(deletionSchema, 'What was deleted'),
    }),
    async (c) => c.json(await removeLine(await editorOf(c), c.req.valid('param').id), 200),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/line-kinds',
      tags,
      summary: 'List the kinds of line',
      description:
        'What a line can say, in the order that the user has given them. Tech and Life have the same ones, except "asks about", which is for questions',
      request: { query: z.strictObject(pageQuery) },
      responses: answers(lineKindPageSchema, 'One page of kinds'),
    }),
    async (c) => c.json(await listLineKinds(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/line-kinds',
      tags,
      summary: 'Create a kind of line',
      description:
        'In Tech and in Life at once. Only if none of the others says it: a few kinds that are used everywhere tell more than many',
      request: { headers: creationHeaders, body: body(newLineKindSchema) },
      responses: answers(lineKindSchema, 'The new kind'),
    }),
    async (c) => {
      const draft = c.req.valid('json');
      return c.json(withVersion(c, await addLineKind(await editorOf(c, draft), draft)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/line-kinds/{id}',
      tags,
      summary: 'Read a kind of line',
      description:
        'With how many lines of it there are in Tech and in Life. GET /lines?kindIds=… lists those of one of them',
      request: { params: kindParams },
      responses: answers(lineKindDetailSchema, 'The kind'),
    }),
    async (c) => c.json(withVersion(c, await getLineKind(c.env.DB, c.req.valid('param').id)), 200),
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/line-kinds/{id}',
      tags,
      summary: 'Change a kind of line',
      description:
        'Only the fields that you send change, in Tech and in Life at once. A new name shows on all lines of this kind. `directed` only matters for lines that are made later',
      request: { params: kindParams, headers: changeHeaders, body: body(lineKindChangeSchema) },
      responses: answers(lineKindSchema, 'The kind as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(
        withVersion(c, await changeLineKind(editor, c.req.valid('param').id, change)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/line-kinds/{id}',
      tags,
      summary: 'Delete a kind of line',
      description:
        'In Tech and in Life at once: `lineCounts` of GET /line-kinds/{id} says how many lines that are. They stay and become "related to", and get it back when it returns. "related to" itself cannot be deleted',
      request: { params: kindParams, headers: changeHeaders },
      responses: answers(
        deletionSchema,
        'What was deleted, and what has changed in this workspace',
      ),
    }),
    async (c) => c.json(await removeLineKind(await editorOf(c), c.req.valid('param').id), 200),
  );
