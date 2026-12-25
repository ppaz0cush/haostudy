import { createRoute } from '@hono/zod-openapi';
import { withVersion } from '../http/changes';
import { answers, createRouter, sendJson } from '../http/router';
import { idParam, pageQuery } from '../http/schemas';
import { z } from '@hono/zod-openapi';
import { getDrawing, getDrawingContent, listDrawings } from './drawings';
import { drawingPageSchema, drawingSchema, sceneSchema } from './schema';

const tags = ['Drawings'];
const params = idParam('drawing', 'drw_01');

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
      path: '/drawings/{id}/content',
      tags,
      summary: 'Read everything in a drawing',
      description:
        'Every line and shape, in the form of the drawing program. Large, and rarely needed',
      request: { params },
      responses: answers(sceneSchema, 'The content as it is stored'),
    }),
    async (c) => sendJson(c, await getDrawingContent(c.env.DB, c.req.valid('param').id)),
  );
