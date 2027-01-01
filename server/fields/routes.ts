import { createRoute, z } from '@hono/zod-openapi';
import { changeHeaders, creationHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { idParam, pageQuery } from '../http/schemas';
import { deletionSchema } from '../shared/deletion';
import { addField, changeField, getField, listFields, removeChoice, removeField } from './fields';
import { fieldChangeSchema, fieldPageSchema, fieldSchema, newFieldSchema } from './schema';

const tags = ['Fields'];
const params = idParam('field', 'fld_difficulty');

export const fieldRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/fields',
      tags,
      summary: 'List fields',
      description:
        'The fields that the user has made, each with its choices. The first one, "fld_type", has the types of concepts as its choices',
      request: { query: z.strictObject(pageQuery) },
      responses: answers(fieldPageSchema, 'One page of fields'),
    }),
    async (c) => c.json(await listFields(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/fields',
      tags,
      summary: 'Create a field',
      description:
        'Every concept can have a value in it from then on. To give it one, change `fields` of the concept',
      request: { headers: creationHeaders, body: body(newFieldSchema) },
      responses: answers(fieldSchema, 'The new field'),
    }),
    async (c) => {
      const draft = c.req.valid('json');
      return c.json(withVersion(c, await addField(await editorOf(c, draft), draft)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/fields/{id}',
      tags,
      summary: 'Read a field',
      description: 'With its choices',
      request: { params },
      responses: answers(fieldSchema, 'The field'),
    }),
    async (c) => c.json(withVersion(c, await getField(c.env.DB, c.req.valid('param').id)), 200),
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/fields/{id}',
      tags,
      summary: 'Change a field',
      description:
        'Its name, its place and its choices. To add a type of concepts, add a choice to "fld_type"',
      request: { params, headers: changeHeaders, body: body(fieldChangeSchema) },
      responses: answers(fieldSchema, 'The field as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(
        withVersion(c, await changeField(editor, c.req.valid('param').id, change)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/fields/{id}',
      tags,
      summary: 'Delete a field',
      description:
        'With its choices. What the concepts have in it is not shown any more, and is there again when the field is restored',
      request: { params, headers: changeHeaders },
      responses: answers(deletionSchema, 'What was deleted'),
    }),
    async (c) => c.json(await removeField(await editorOf(c), c.req.valid('param').id), 200),
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/choices/{id}',
      tags,
      summary: 'Delete a choice of a field, or a type',
      description:
        'The concepts that have it stay. Those of a type have none then, and get it back when it is restored',
      request: { params: idParam('choice', 'cho_hard'), headers: changeHeaders },
      responses: answers(
        deletionSchema,
        'What was deleted, and which concepts have lost their type',
      ),
    }),
    async (c) => c.json(await removeChoice(await editorOf(c), c.req.valid('param').id), 200),
  );
