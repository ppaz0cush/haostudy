import { createRoute, z } from '@hono/zod-openapi';
import { withVersion } from '../http/changes';
import { answers, createRouter } from '../http/router';
import { idParam, pageQuery } from '../http/schemas';
import { getLine, getLineKind, listLineKinds, listLines } from './lines';
import {
  lineKindPageSchema,
  lineKindDetailSchema,
  linePageSchema,
  lineQuery,
  lineSchema,
} from './schema';

const tags = ['Lines'];

/** Only for reading: the user makes lines himself (docs/decisions/0017-only-the-user-draws.md). */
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
      method: 'get',
      path: '/lines/{id}',
      tags,
      summary: 'Read a line',
      description: 'GET /concepts/{id} returns all lines of a concept in one answer',
      request: { params: idParam('line', 'rel_01') },
      responses: answers(lineSchema, 'The line'),
    }),
    async (c) => c.json(withVersion(c, await getLine(c.env.DB, c.req.valid('param').id)), 200),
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
      method: 'get',
      path: '/line-kinds/{id}',
      tags,
      summary: 'Read a kind of line',
      description: 'GET /lines?kindIds=… lists the lines of this kind',
      request: { params: idParam('kind of line', 'rlt_uses') },
      responses: answers(lineKindDetailSchema, 'The kind'),
    }),
    async (c) => c.json(withVersion(c, await getLineKind(c.env.DB, c.req.valid('param').id)), 200),
  );
