import { createRoute, z } from '@hono/zod-openapi';
import { withVersion } from '../http/changes';
import { answers, createRouter, sendJson } from '../http/router';
import { idParam, pageQuery } from '../http/schemas';
import { getDrawing, getDrawingContent, getElements, listDrawings } from './drawings';
import { drawingPageSchema, drawingSchema, elementsSchema, sceneSchema } from './schema';

const tags = ['Drawings'];
const params = idParam('drawing', 'drw_01');

/** Only for reading: the user draws himself, to learn by it (docs/decisions/0017-only-the-user-draws.md). */
export const drawingRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/drawings',
      tags,
      summary: 'List drawings',
      description: 'With the text in them and the concept or question they belong to',
      request: { query: z.strictObject(pageQuery) },
      responses: answers(drawingPageSchema, 'One page of drawings, the one edited last first'),
    }),
    async (c) => c.json(await listDrawings(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/drawings/{id}',
      tags,
      summary: 'Read a drawing',
      description: 'Its text and a picture of it are enough to know what it shows',
      request: { params },
      responses: answers(drawingSchema, 'The drawing'),
    }),
    async (c) => c.json(withVersion(c, await getDrawing(c.env.DB, c.req.valid('param').id)), 200),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/drawings/{id}/elements',
      tags,
      summary: 'Read what a drawing consists of',
      description:
        'Its shapes, words and arrows with their ids, what the arrows connect, and to which concept something on it leads',
      request: { params },
      responses: answers(elementsSchema, 'The elements'),
    }),
    async (c) => c.json(withVersion(c, await getElements(c.env.DB, c.req.valid('param').id)), 200),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/drawings/{id}/content',
      tags,
      summary: 'Read everything in a drawing',
      description:
        'Everything in the form of the drawing program. Large, and rarely needed: see its elements',
      request: { params },
      responses: answers(sceneSchema, 'The content as it is stored'),
    }),
    async (c) => sendJson(c, await getDrawingContent(c.env.DB, c.req.valid('param').id)),
  );
