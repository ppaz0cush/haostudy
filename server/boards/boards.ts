import { createBoard, deleteBoard, updateBoard, type Id } from '@/domain';
import { isBetween } from '../connections/connections';
import { TITLES, toConnection } from '../connections/schema';
import { describeDeletion, type Deletion } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { changeDates, ORDERS } from '../shared/fields';
import { listPage, type Page } from '../shared/pages';
import { read } from '../shared/read';
import { notFound, requireReferences } from '../shared/references';
import {
  all,
  allOf,
  belongsTo,
  type Condition,
  CURRENT_WORKSPACE,
  none,
  refersTo,
  select,
  withIds,
} from '../shared/selection';
import { differing } from '../shared/working-copy';
import { placeNodes } from './placement';
import {
  NODE_TITLE,
  toBoard,
  toNode,
  type BoardAnswer,
  type BoardChange,
  type BoardDetail,
  type BoardFilter,
  type BoardPart,
  type NewBoard,
} from './schema';

const BOARD_ORDERS = { ...ORDERS, title: 't.name COLLATE NOCASE, t.id' };

export const listBoards = (
  db: D1Database,
  { topicIds, sort, limit, offset }: BoardFilter,
): Promise<Page<BoardAnswer>> =>
  listPage(db, {
    limit,
    offset,
    table: 'boards',
    conditions: topicIds ? [refersTo('boards', 'topicIds', topicIds)] : [],
    order: BOARD_ORDERS[sort],
    convert: toBoard,
  });

export const nodesOf = (boardId: Id) =>
  select(
    'boardNodes',
    belongsTo([boardId], 'board_nodes_once_per_board'),
    'ORDER BY t.y, t.x, t.id',
  );

/** What a board draws: everything between its concepts that the user has not hidden there. */
const drawnOn = (boardId: Id): Condition =>
  allOf([
    isBetween({
      select: `SELECT concept_id FROM board_nodes INDEXED BY board_nodes_once_per_board
               WHERE workspace_id = ${CURRENT_WORKSPACE} AND board_id = ?`,
      values: [boardId],
    }),
    {
      sql: `t.id NOT IN (SELECT relationship_id FROM board_hidden_relationships
                         WHERE workspace_id = ${CURRENT_WORKSPACE} AND board_id = ?)`,
      values: [boardId],
    },
  ]);

export async function getBoard(
  db: D1Database,
  id: Id,
  include: readonly BoardPart[],
): Promise<BoardDetail> {
  const hasNodes = include.includes('nodes');
  const hasConnections = include.includes('connections');
  const found = await read(db, {
    boards: withIds('boards', [id]),
    nodes: { ...(hasNodes ? nodesOf(id) : none('boardNodes')), also: NODE_TITLE },
    connections: {
      ...(hasConnections ? select('relationships', drawnOn(id)) : none('relationships')),
      also: TITLES,
    },
    kinds: hasConnections ? all('relationshipTypes') : none('relationshipTypes'),
  });
  const [board] = found.boards;
  if (!board) throw notFound('boards', id);
  const kinds = found.kinds.map(({ value }) => value);
  return {
    ...toBoard(board),
    ...(hasNodes && { nodes: found.nodes.map(({ value, also }) => toNode(value, also.title)) }),
    ...(hasConnections && {
      connections: found.connections.map((connection) => toConnection(connection, kinds)),
    }),
  };
}

export const addBoard = (
  editor: Editor,
  { nodes = [], ...draft }: NewBoard,
): Promise<BoardAnswer> => {
  const conceptIds = nodes.map(({ conceptId }) => conceptId);
  return edit(editor, {
    load: [
      none('boards'),
      none('boardNodes'),
      withIds('topics', draft.topicIds),
      withIds('concepts', conceptIds),
      select('relationships', isBetween(conceptIds)),
    ],
    change: (copy) => {
      requireReferences(copy, 'topics', 'body.topicIds', draft.topicIds);
      requireReferences(copy, 'concepts', 'body.nodes', conceptIds);
      const { id } = createBoard(copy, draft, placeNodes(copy, [], nodes));
      return toBoard(copy.found('boards', id));
    },
  });
};

export const changeBoard = (
  editor: Editor,
  id: Id,
  { createdAt, updatedAt, hiddenConnectionIds, ...content }: BoardChange,
): Promise<BoardAnswer> =>
  editRecord(editor, {
    table: 'boards',
    id,
    load: [withIds('topics', content.topicIds), withIds('relationships', hiddenConnectionIds)],
    change: (copy, board) => {
      requireReferences(copy, 'topics', 'body.topicIds', content.topicIds);
      requireReferences(copy, 'relationships', 'body.hiddenConnectionIds', hiddenConnectionIds);
      const patch = differing(board, { ...content, hiddenRelationshipIds: hiddenConnectionIds });
      if (patch) updateBoard(copy, id, patch);
      changeDates(copy, 'boards', id, { createdAt, updatedAt });
      return toBoard(copy.found('boards', id));
    },
  });

export const removeBoard = (editor: Editor, id: Id): Promise<Deletion> =>
  editRecord(editor, {
    table: 'boards',
    id,
    load: [nodesOf(id)],
    change: (copy) => {
      deleteBoard(copy, id);
      return describeDeletion(copy);
    },
  });
