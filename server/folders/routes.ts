import { createRoute, z } from '@hono/zod-openapi';
import { changeHeaders, creationHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { idParam, pageQuery } from '../http/schemas';
import { deletionSchema } from '../shared/deletion';
import { addFolder, changeFolder, getFolder, listFolders, removeFolder } from './folders';
import { folderChangeSchema, folderPageSchema, folderSchema, newFolderSchema } from './schema';

const tags = ['Folders and table views'];
const params = idParam('folder', 'fol_kafka');

export const folderRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/folders',
      tags,
      summary: 'List folders',
      description:
        'All folders as the left side of the app shows them: each one is followed by those in it. With the names of their table views',
      request: { query: z.strictObject(pageQuery) },
      responses: answers(folderPageSchema, 'One page of folders'),
    }),
    async (c) => c.json(await listFolders(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/folders',
      tags,
      summary: 'Create a folder',
      description: 'It is empty. POST /table-views puts a table view into it',
      request: { headers: creationHeaders, body: body(newFolderSchema) },
      responses: answers(folderSchema, 'The new folder'),
    }),
    async (c) => {
      const draft = c.req.valid('json');
      return c.json(withVersion(c, await addFolder(await editorOf(c, draft), draft)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/folders/{id}',
      tags,
      summary: 'Read a folder',
      description: 'With the names of its table views',
      request: { params },
      responses: answers(folderSchema, 'The folder'),
    }),
    async (c) => c.json(withVersion(c, await getFolder(c.env.DB, c.req.valid('param').id)), 200),
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/folders/{id}',
      tags,
      summary: 'Change a folder',
      description: 'Renames it, or moves it together with everything in it',
      request: { params, headers: changeHeaders, body: body(folderChangeSchema) },
      responses: answers(folderSchema, 'The folder as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(
        withVersion(c, await changeFolder(editor, c.req.valid('param').id, change)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/folders/{id}',
      tags,
      summary: 'Delete a folder',
      description: 'With the folders and table views in it. No concept is deleted',
      request: { params, headers: changeHeaders },
      responses: answers(deletionSchema, 'What was deleted'),
    }),
    async (c) => c.json(await removeFolder(await editorOf(c), c.req.valid('param').id), 200),
  );
