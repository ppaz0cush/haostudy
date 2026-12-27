import { createRoute, z } from '@hono/zod-openapi';
import { changeHeaders, creationHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { idParam, pageQuery } from '../http/schemas';
import { deletionSchema } from '../shared/deletion';
import { newViewSchema, viewChangeSchema, viewPageSchema, viewSchema } from './schema';
import { addView, changeView, getView, listViews, removeView } from './views';

const tags = ['Views'];
const params = idParam('view', 'viw_weak');

export const viewRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/views',
      tags,
      summary: 'List saved views',
      description:
        'They tell what "my weak questions" and the like mean to the user. A page of the app without any shows one with the name "All", which has everything',
      request: { query: z.strictObject(pageQuery) },
      responses: answers(viewPageSchema, 'One page of views, in the order of the user'),
    }),
    async (c) => c.json(await listViews(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/views',
      tags,
      summary: 'Save a view',
      description:
        'It gets the last place unless you say otherwise, and looks like the first view of the app in everything that you do not say. If its page has no saved view so far, "All" is saved with it; one with the name "All" becomes that one',
      request: { headers: creationHeaders, body: body(newViewSchema) },
      responses: answers(viewSchema, 'The new view'),
    }),
    async (c) => {
      const draft = c.req.valid('json');
      return c.json(withVersion(c, await addView(await editorOf(c, draft), draft)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/views/{id}',
      tags,
      summary: 'Read a view',
      description: 'What it shows and how. The lists with the same filters say what is in it',
      request: { params },
      responses: answers(viewSchema, 'The view'),
    }),
    async (c) => c.json(withVersion(c, await getView(c.env.DB, c.req.valid('param').id)), 200),
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/views/{id}',
      tags,
      summary: 'Change a view',
      description:
        'What it shows, how it looks, its name and its place. The page on which it is stays the same',
      request: { params, headers: changeHeaders, body: body(viewChangeSchema) },
      responses: answers(viewSchema, 'The view as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(withVersion(c, await changeView(editor, c.req.valid('param').id, change)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/views/{id}',
      tags,
      summary: 'Delete a view',
      description: 'What it shows stays. The last one of a page cannot be deleted',
      request: { params, headers: changeHeaders },
      responses: answers(deletionSchema, 'What was deleted'),
    }),
    async (c) => c.json(await removeView(await editorOf(c), c.req.valid('param').id), 200),
  );
