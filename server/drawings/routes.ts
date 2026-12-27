import { createRoute, z } from '@hono/zod-openapi';
import { changeHeaders, creationHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter, sendJson } from '../http/router';
import { idParam, pageQuery } from '../http/schemas';
import { addDrawing, changeDrawing } from './change';
import { getDrawing, getDrawingContent, getElements, listDrawings } from './drawings';
import {
  drawingAddedSchema,
  drawingChangeSchema,
  drawingPageSchema,
  drawingSchema,
  elementsSchema,
  newDrawingSchema,
  sceneSchema,
} from './schema';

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
      method: 'post',
      path: '/drawings',
      tags,
      summary: 'Draw something',
      description:
        'Creates a drawing and shows it in a text. Shapes fit their words and are arranged by how arrows connect them, unless you give places. The app makes a picture of it when the user sees it',
      request: { headers: creationHeaders, body: body(newDrawingSchema) },
      responses: answers(drawingAddedSchema, 'The new drawing, with the place of each element'),
    }),
    async (c) => {
      const drawing = c.req.valid('json');
      return c.json(withVersion(c, await addDrawing(await editorOf(c, drawing), drawing)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/drawings/{id}',
      tags,
      summary: 'Change a drawing',
      description:
        'Adds, changes and removes elements by their ids. Everything else stays exactly as the user has drawn it',
      request: { params, headers: changeHeaders, body: body(drawingChangeSchema) },
      responses: answers(elementsSchema, 'All elements as they are now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      const { id } = c.req.valid('param');
      return c.json(withVersion(c, await changeDrawing(editor, id, change)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/drawings/{id}/elements',
      tags,
      summary: 'Read what a drawing consists of',
      description:
        'Its shapes, words and arrows with their ids, in the form in which you can change them. Also of drawings that the user has made by hand',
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
