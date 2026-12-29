import { createRoute } from '@hono/zod-openapi';
import { changeHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { idParam } from '../http/schemas';
import { deletionSchema } from '../shared/deletion';
import { changeBoard, getBoard, listBoards, removeBoard } from './boards';
import {
  boardChangeSchema,
  boardDetailSchema,
  boardPageSchema,
  boardParts,
  boardQuery,
  boardSchema,
} from './schema';

const tags = ['Boards'];
const params = idParam('board', 'brd_reading');

/**
 * Whoever has a key reads what is on a board, and changes what is said about it. Only the user makes boards and draws on them
 * (docs/decisions/0017-only-the-user-draws.md).
 */
export const boardRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/boards',
      tags,
      summary: 'List boards',
      description: 'What is on a board is not part of the list',
      request: { query: boardQuery },
      responses: answers(boardPageSchema, 'One page of boards'),
    }),
    async (c) => c.json(await listBoards(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/boards/{id}',
      tags,
      summary: 'Read a board',
      description:
        'With its concepts, where they are, the frames around them, and the connections between them. `version` changes also when a node or a frame does',
      request: { params, query: boardParts },
      responses: answers(boardDetailSchema, 'The board'),
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      return c.json(
        withVersion(c, await getBoard(c.env.DB, id, c.req.valid('query').include)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/boards/{id}',
      tags,
      summary: 'Change what is said about a board',
      description:
        'Its name, description, topics, subpages and priority. Only the fields that you send change. What is on it, only the user changes in the app',
      request: { params, headers: changeHeaders, body: body(boardChangeSchema) },
      responses: answers(boardSchema, 'The board as it is now'),
    }),
    async (c) => {
      const change = c.req.valid('json');
      const editor = await editorOf(c, change);
      return c.json(
        withVersion(c, await changeBoard(editor, c.req.valid('param').id, change)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/boards/{id}',
      tags,
      summary: 'Delete a board',
      description: 'The arrangement is lost with it. The concepts and their connections stay',
      request: { params, headers: changeHeaders },
      responses: answers(deletionSchema, 'What was deleted'),
    }),
    async (c) => c.json(await removeBoard(await editorOf(c), c.req.valid('param').id), 200),
  );
