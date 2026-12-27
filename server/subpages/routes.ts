import { createRoute, z } from '@hono/zod-openapi';
import { changeHeaders, creationHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { idParam, pageQuery } from '../http/schemas';
import { deletionSchema } from '../shared/deletion';
import { newSubpageSchema, subpageChangeSchema, subpagePageSchema, subpageSchema } from './schema';
import { addSubpage, changeSubpage, getSubpage, listSubpages, removeSubpage } from './subpages';

const tags = ['Subpages'];
const params = idParam('subpage', 'sub_java');

export const subpageRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/subpages',
      tags,
      summary: 'List subpages',
      description: '`parentId` says what is in what',
      request: { query: z.strictObject(pageQuery) },
      responses: answers(subpagePageSchema, 'One page of the list'),
    }),
    async (c) => c.json(await listSubpages(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/subpages',
      tags,
      summary: 'Create a subpage',
      description: 'It gets the last place unless you say otherwise',
      request: { headers: creationHeaders, body: body(newSubpageSchema) },
      responses: answers(subpageSchema, 'The new subpage'),
    }),
    async (c) => {
      const draft = c.req.valid('json');
      return c.json(withVersion(c, await addSubpage(await editorOf(c, draft), draft)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/subpages/{id}',
      tags,
      summary: 'Read a subpage',
      description: 'What is on it: GET /concepts?subpageId=…, or /questions or /boards',
      request: { params },
      responses: answers(subpageSchema, 'The subpage'),
    }),
    async (c) => c.json(withVersion(c, await getSubpage(c.env.DB, c.req.valid('param').id)), 200),
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/subpages/{id}',
      tags,
      summary: 'Change a subpage',
      description:
        'Only the fields that you send change. To put something on it, change `subpageIds` of that',
      request: { params, headers: changeHeaders, body: body(subpageChangeSchema) },
      responses: answers(subpageSchema, 'The subpage as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(
        withVersion(c, await changeSubpage(editor, c.req.valid('param').id, change)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/subpages/{id}',
      tags,
      summary: 'Delete a subpage',
      description: 'With the subpages in it and their views. What is on them stays',
      request: { params, headers: changeHeaders },
      responses: answers(deletionSchema, 'What was deleted, and what was on it'),
    }),
    async (c) => c.json(await removeSubpage(await editorOf(c), c.req.valid('param').id), 200),
  );
