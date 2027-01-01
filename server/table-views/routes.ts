import { createRoute } from '@hono/zod-openapi';
import { changeHeaders, creationHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { idParam } from '../http/schemas';
import { deletionSchema } from '../shared/deletion';
import {
  newTableViewSchema,
  tableViewChangeSchema,
  tableViewPageSchema,
  tableViewQuery,
  tableViewSchema,
} from './schema';
import {
  addTableView,
  changeTableView,
  getTableView,
  listTableViews,
  removeTableView,
} from './table-views';

const tags = ['Folders and table views'];
const params = idParam('table view', 'tbv_weak');

export const tableViewRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/table-views',
      tags,
      summary: 'List table views',
      description:
        'With their filters and columns. GET /concepts?tableViewId=… has the concepts that one shows',
      request: { query: tableViewQuery },
      responses: answers(tableViewPageSchema, 'One page of table views'),
    }),
    async (c) => c.json(await listTableViews(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/table-views',
      tags,
      summary: 'Create a table view',
      description:
        'The last tab of its folder unless you say otherwise. Try the filter with GET /concepts first, which has the same one',
      request: { headers: creationHeaders, body: body(newTableViewSchema) },
      responses: answers(tableViewSchema, 'The new table view'),
    }),
    async (c) => {
      const draft = c.req.valid('json');
      return c.json(withVersion(c, await addTableView(await editorOf(c, draft), draft)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/table-views/{id}',
      tags,
      summary: 'Read a table view',
      description: 'Its filter, columns and sorting',
      request: { params },
      responses: answers(tableViewSchema, 'The table view'),
    }),
    async (c) =>
      c.json(withVersion(c, await getTableView(c.env.DB, c.req.valid('param').id)), 200),
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/table-views/{id}',
      tags,
      summary: 'Change a table view',
      description: 'Only what you send changes, also of its filter',
      request: { params, headers: changeHeaders, body: body(tableViewChangeSchema) },
      responses: answers(tableViewSchema, 'The table view as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(
        withVersion(c, await changeTableView(editor, c.req.valid('param').id, change)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/table-views/{id}',
      tags,
      summary: 'Delete a table view',
      description: 'The concepts that it shows stay',
      request: { params, headers: changeHeaders },
      responses: answers(deletionSchema, 'What was deleted'),
    }),
    async (c) => c.json(await removeTableView(await editorOf(c), c.req.valid('param').id), 200),
  );
