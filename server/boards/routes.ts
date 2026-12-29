import { createRoute, z } from '@hono/zod-openapi';
import { changeHeaders, creationHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { idParam } from '../http/schemas';
import { deletionSchema } from '../shared/deletion';
import { addBoard, changeBoard, getBoard, listBoards, removeBoard } from './boards';
import { addFrames, changeFrames, removeFrame } from './frames';
import { addNodes, changeNodes, removeNode } from './nodes';
import {
  boardChangeSchema,
  boardDetailSchema,
  boardPageSchema,
  boardParts,
  boardQuery,
  boardSchema,
  frameChangesSchema,
  framesSchema,
  newBoardSchema,
  newFramesSchema,
  newNodesSchema,
  nodeChangesSchema,
  nodesSchema,
} from './schema';

const tags = ['Boards'];
const params = idParam('board', 'brd_reading');

const nodeRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'post',
      path: '/boards/{id}/nodes',
      tags,
      summary: 'Put concepts on a board',
      description:
        'Their connections to what is already there are drawn automatically. Without a position they get a place below everything else. A concept that is on the board already stays where it is',
      request: { params, headers: changeHeaders, body: body(newNodesSchema) },
      responses: answers(nodesSchema, 'The nodes of these concepts'),
    }),
    async (c) => {
      const { nodes } = c.req.valid('json');
      const editor = await editorOf(c, { nodes });
      return c.json(withVersion(c, await addNodes(editor, c.req.valid('param').id, nodes)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/boards/{id}/nodes',
      tags,
      summary: 'Arrange a board',
      description:
        'Moves, resizes or colors any number of nodes in one step. Leave about 30 between them so that the connections stay visible. The user has arranged the board by hand, so only move what you were asked to',
      request: { params, headers: changeHeaders, body: body(nodeChangesSchema) },
      responses: answers(nodesSchema, 'These nodes as they are now'),
    }),
    async (c) => {
      const { nodes } = c.req.valid('json');
      const editor = await editorOf(c, { nodes });
      return c.json(withVersion(c, await changeNodes(editor, c.req.valid('param').id, nodes)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/boards/{id}/nodes/{conceptId}',
      tags,
      summary: 'Take a concept off a board',
      description: 'The concept itself and its connections stay',
      request: {
        params: params.extend({
          conceptId: z
            .string()
            .meta({ description: 'The id of the concept', example: 'cpt_cache_aside' }),
        }),
        headers: changeHeaders,
      },
      responses: answers(deletionSchema, 'What was deleted, and what has changed'),
    }),
    async (c) => {
      const { id, conceptId } = c.req.valid('param');
      return c.json(await removeNode(await editorOf(c), id, conceptId), 200);
    },
  );

const frameRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'post',
      path: '/boards/{id}/frames',
      tags,
      summary: 'Draw frames on a board',
      description:
        'A frame groups concepts of this board under a title. A concept is in one frame at most, and whatever is in a frame moves with it',
      request: { params, headers: changeHeaders, body: body(newFramesSchema) },
      responses: answers(framesSchema, 'The new frames'),
    }),
    async (c) => {
      const { frames } = c.req.valid('json');
      const editor = await editorOf(c, { frames });
      return c.json(withVersion(c, await addFrames(editor, c.req.valid('param').id, frames)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/boards/{id}/frames',
      tags,
      summary: 'Change frames of a board',
      description:
        'Renames, colors, moves or resizes frames, or puts more concepts into them. To take a concept out, send its node with the `frameId` null',
      request: { params, headers: changeHeaders, body: body(frameChangesSchema) },
      responses: answers(framesSchema, 'These frames as they are now'),
    }),
    async (c) => {
      const { frames } = c.req.valid('json');
      const editor = await editorOf(c, { frames });
      const { id } = c.req.valid('param');
      return c.json(withVersion(c, await changeFrames(editor, id, frames)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/boards/{id}/frames/{frameId}',
      tags,
      summary: 'Delete a frame',
      description: 'What is in it stays on the board, where it is',
      request: {
        params: params.extend({
          frameId: z.string().meta({ description: 'The id of the frame', example: 'frm_reading' }),
        }),
        headers: changeHeaders,
      },
      responses: answers(deletionSchema, 'What was deleted, and what has changed'),
    }),
    async (c) => {
      const { id, frameId } = c.req.valid('param');
      return c.json(await removeFrame(await editorOf(c), id, frameId), 200);
    },
  );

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
      method: 'post',
      path: '/boards',
      tags,
      summary: 'Create a board',
      description:
        'With concepts, if you name some. Up to 100 without a position are arranged from top to bottom by the direction of their connections, more in rows',
      request: { headers: creationHeaders, body: body(newBoardSchema) },
      responses: answers(boardSchema, 'The new board'),
    }),
    async (c) => {
      const draft = c.req.valid('json');
      return c.json(withVersion(c, await addBoard(await editorOf(c, draft), draft)), 200);
    },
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
      summary: 'Change a board',
      description: 'Only the fields that you send change',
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
  )
  .route('/', nodeRoutes)
  .route('/', frameRoutes);
