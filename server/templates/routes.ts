import { createRoute, z } from '@hono/zod-openapi';
import { changeHeaders, creationHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { idParam, pageQuery } from '../http/schemas';
import { deletionSchema } from '../shared/deletion';
import {
  newTemplateSchema,
  templateChangeSchema,
  templatePageSchema,
  templateSchema,
} from './schema';
import {
  addTemplate,
  changeTemplate,
  getTemplate,
  listTemplates,
  removeTemplate,
} from './templates';

const tags = ['Templates'];
const params = idParam('template', 'tpl_design');

export const templateRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/templates',
      tags,
      summary: 'List templates',
      description:
        'All templates with their headings, in the order that the user has given them. When you write a new text for the user, choose the one that fits and keep its headings, their order and their level',
      request: { query: z.strictObject(pageQuery) },
      responses: answers(templatePageSchema, 'One page of templates'),
    }),
    async (c) => c.json(await listTemplates(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/templates',
      tags,
      summary: 'Create a template',
      description: 'It gets the last place unless you say otherwise',
      request: { headers: creationHeaders, body: body(newTemplateSchema) },
      responses: answers(templateSchema, 'The new template'),
    }),
    async (c) => {
      const draft = c.req.valid('json');
      return c.json(withVersion(c, await addTemplate(await editorOf(c, draft), draft)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/templates/{id}',
      tags,
      summary: 'Read a template',
      description: 'Its name, and what a text starts with',
      request: { params },
      responses: answers(templateSchema, 'The template'),
    }),
    async (c) => c.json(withVersion(c, await getTemplate(c.env.DB, c.req.valid('param').id)), 200),
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/templates/{id}',
      tags,
      summary: 'Change a template',
      description:
        'Its name, its place and its topics. Its text is changed like any other, with the id of the template: see PUT /documents/{id} and the blocks',
      request: { params, headers: changeHeaders, body: body(templateChangeSchema) },
      responses: answers(templateSchema, 'The template as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(
        withVersion(c, await changeTemplate(editor, c.req.valid('param').id, change)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/templates/{id}',
      tags,
      summary: 'Delete a template',
      description: 'Texts that were started with it stay as they are',
      request: { params, headers: changeHeaders },
      responses: answers(deletionSchema, 'What was deleted'),
    }),
    async (c) => c.json(await removeTemplate(await editorOf(c), c.req.valid('param').id), 200),
  );
