import { createRoute, z } from '@hono/zod-openapi';
import { changeHeaders, creationHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { idParam, listOf, pageQuery } from '../http/schemas';
import { deletionSchema } from '../shared/deletion';
import {
  addConnection,
  changeConnection,
  getConnection,
  listConnections,
  removeConnection,
} from './connections';
import { addKind, changeKind, getKind, listKinds, removeKind } from './kinds';
import {
  connectionChangeSchema,
  connectionPageSchema,
  connectionSchema,
  kindChangeSchema,
  kindPageSchema,
  kindSchema,
  newConnectionSchema,
  newKindSchema,
} from './schema';

const tags = ['Connections'];
const params = idParam('connection', 'rel_01');
const kindParams = idParam('kind of connection', 'rlt_uses');

const kindRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/connection-kinds',
      tags,
      summary: 'List the kinds of connection',
      description: 'What a connection can say, in the order that the user has given them',
      request: { query: z.strictObject(pageQuery) },
      responses: answers(kindPageSchema, 'One page of kinds'),
    }),
    async (c) => c.json(await listKinds(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/connection-kinds',
      tags,
      summary: 'Create a kind of connection',
      description:
        'Only if none of the others says it: a few kinds that are used everywhere tell more than many',
      request: { headers: creationHeaders, body: body(newKindSchema) },
      responses: answers(kindSchema, 'The new kind'),
    }),
    async (c) => {
      const draft = c.req.valid('json');
      return c.json(withVersion(c, await addKind(await editorOf(c, draft), draft)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/connection-kinds/{id}',
      tags,
      summary: 'Read a kind of connection',
      description: 'GET /connections?kindIds=… lists the connections of this kind',
      request: { params: kindParams },
      responses: answers(kindSchema, 'The kind'),
    }),
    async (c) => c.json(withVersion(c, await getKind(c.env.DB, c.req.valid('param').id)), 200),
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/connection-kinds/{id}',
      tags,
      summary: 'Change a kind of connection',
      description:
        'Only the fields that you send change. A new name shows on all connections of this kind. `directed` only matters for connections that are created later',
      request: { params: kindParams, headers: changeHeaders, body: body(kindChangeSchema) },
      responses: answers(kindSchema, 'The kind as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(withVersion(c, await changeKind(editor, c.req.valid('param').id, change)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/connection-kinds/{id}',
      tags,
      summary: 'Delete a kind of connection',
      description:
        'Its connections stay and become "related to". Where two concepts are "related to" each other already, the two connections become one. The kind "related to" itself cannot be deleted',
      request: { params: kindParams, headers: changeHeaders },
      responses: answers(deletionSchema, 'What was deleted, and what has changed'),
    }),
    async (c) => c.json(await removeKind(await editorOf(c), c.req.valid('param').id), 200),
  );

export const connectionRoutes = createRouter()
  .route('/', kindRoutes)
  .openapi(
    createRoute({
      method: 'get',
      path: '/connections',
      tags,
      summary: 'List connections',
      description:
        'The newest first. For the surroundings of a concept over several steps, use GET /graph',
      request: {
        query: z.strictObject({
          conceptIds: listOf(
            z.string(),
            'Only connections that begin or end at one of these concepts',
          ),
          kindIds: listOf(z.string(), 'Ids of kinds of connection'),
          ...pageQuery,
        }),
      },
      responses: answers(connectionPageSchema, 'One page of connections'),
    }),
    async (c) => c.json(await listConnections(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/connections',
      tags,
      summary: 'Connect two concepts',
      description:
        'Reads as a sentence: source, kind, target. Read `reads` in the answer to see whether the direction is right. If the same connection exists already, you get that one, and nothing is created',
      request: { headers: creationHeaders, body: body(newConnectionSchema) },
      responses: answers(connectionSchema, 'The connection'),
    }),
    async (c) => {
      const draft = c.req.valid('json');
      return c.json(withVersion(c, await addConnection(await editorOf(c, draft), draft)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/connections/{id}',
      tags,
      summary: 'Read a connection',
      description: 'GET /concepts/{id} returns all connections of a concept in one answer',
      request: { params },
      responses: answers(connectionSchema, 'The connection'),
    }),
    async (c) =>
      c.json(withVersion(c, await getConnection(c.env.DB, c.req.valid('param').id)), 200),
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/connections/{id}',
      tags,
      summary: 'Change a connection',
      description:
        'Its kind, its direction or its words. If another connection says the same afterwards, the two become one: the answer is the one that remains, and its id can be another',
      request: { params, headers: changeHeaders, body: body(connectionChangeSchema) },
      responses: answers(connectionSchema, 'The connection as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(
        withVersion(c, await changeConnection(editor, c.req.valid('param').id, change)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/connections/{id}',
      tags,
      summary: 'Delete a connection',
      description:
        'It disappears everywhere, also from all boards. To hide it on one board only, use `hiddenConnectionIds` of the board',
      request: { params, headers: changeHeaders },
      responses: answers(deletionSchema, 'What was deleted'),
    }),
    async (c) => c.json(await removeConnection(await editorOf(c), c.req.valid('param').id), 200),
  );
