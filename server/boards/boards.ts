import {
  addConceptToBoard,
  arrangeBoard,
  createBoard,
  createId,
  deleteBoard,
  EMPTY_DRAWING,
  nowIso,
  updateBoard,
  type BoardField,
  type Id,
  type Rule,
} from '@/domain';
import { isBetween } from '../connections/connections';
import { ENDS, toConnection } from '../connections/schema';
import { prepareTexts } from '../search/texts';
import {
  asksForWords,
  hasWords,
  linkSql,
  meetsConditions,
  type SqlFact,
  valueSql,
} from '../shared/conditions';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { changeDates, hasOneOf, ORDERS } from '../shared/fields';
import { listPage, type Page } from '../shared/pages';
import { read } from '../shared/read';
import { notFound, requireReferences, requireSubpages } from '../shared/references';
import {
  all,
  allOf,
  type Condition,
  isOneOf,
  matchesLinks,
  CURRENT_WORKSPACE,
  none,
  refersTo,
  select,
  withIds,
} from '../shared/selection';
import type { RecordStep, Step } from '../shared/steps';
import { differing, type WorkingCopy } from '../shared/working-copy';
import { draw } from './frames';
import { contentsOf, framesOf, nodesOf, requireGraph } from './on-board';
import { MOST_ARRANGED, placeNodes, rearrange } from './placement';
import {
  NODE_CONCEPT,
  toBoard,
  toFrame,
  toNode,
  type BoardAnswer,
  type BoardChange,
  type BoardDetail,
  type BoardFilter,
  type BoardPart,
  type NewBoard,
} from './schema';

const BOARD_ORDERS = { ...ORDERS, title: 't.name COLLATE NOCASE, t.id' };

/** The boards that show something, or one of these concepts. */
const shows = (conceptIds?: readonly Id[]): Condition => {
  const { sql, values } = conceptIds ? isOneOf('n.concept_id', conceptIds) : allOf([]);
  return {
    sql: `t.id IN (SELECT n.board_id FROM board_nodes n WHERE n.workspace_id = ${CURRENT_WORKSPACE} AND ${sql})`,
    values,
  };
};

const FACTS: Record<BoardField, SqlFact> = {
  topics: linkSql('boards', 'topicIds'),
  concepts: { has: (value) => shows(value.map(String)), isFilled: shows() },
  priority: valueSql('t.priority'),
  words: { has: ([text]) => hasWords('boards', String(text)) },
};

/** The conditions are those of the filters in the app, see `filterBoards`. */
export async function listBoards(
  db: D1Database,
  { sort, limit, offset, ...filter }: BoardFilter,
): Promise<Page<BoardAnswer>> {
  const asksWords = filter.text || asksForWords(filter.advanced);
  const isComplete = !asksWords || (await prepareTexts(db));
  return listPage(db, {
    limit,
    offset,
    table: 'boards',
    isComplete,
    conditions: [
      ...(filter.subpageId ? [refersTo('boards', 'subpageIds', [filter.subpageId])] : []),
      ...matchesLinks('boards', 'topicIds', filter.topicIds, filter.topicMatch),
      ...meetsConditions({ combinator: 'and', rules: [chosenConcepts(filter)] }, FACTS),
      ...hasOneOf('t.priority', filter.priority),
      ...(filter.text ? [hasWords('boards', filter.text)] : []),
      ...meetsConditions(filter.advanced, FACTS),
    ],
    order: BOARD_ORDERS[sort],
    convert: toBoard,
  });
}

/** That filter as a condition, which says nothing without a choice. */
const chosenConcepts = ({
  conceptIds = [],
  conceptMatch,
}: Pick<BoardFilter, 'conceptIds' | 'conceptMatch'>): Rule<BoardField> => ({
  field: 'concepts',
  operator: conceptMatch,
  value: conceptIds,
  muted: false,
});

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
  const hasFrames = include.includes('frames');
  const hasConnections = include.includes('connections');
  const found = await read(db, {
    boards: withIds('boards', [id]),
    // Which of them are in a frame depends on both.
    nodes: {
      ...(hasNodes || hasFrames ? nodesOf([id]) : none('boardNodes')),
      also: NODE_CONCEPT,
    },
    frames: hasNodes || hasFrames ? framesOf([id]) : none('boardFrames'),
    connections: {
      ...(hasConnections ? select('relationships', drawnOn(id)) : none('relationships')),
      also: ENDS,
    },
    kinds: hasConnections ? all('relationshipTypes') : none('relationshipTypes'),
  });
  const [board] = found.boards;
  if (!board) throw notFound('boards', id);
  const kinds = found.kinds.map(({ value }) => value);
  const frames = found.frames.map(({ value }) => value);
  const nodes = found.nodes.map(({ value }) => value);
  return {
    ...toBoard(board),
    ...(hasNodes && { nodes: found.nodes.map((node) => toNode(node, frames)) }),
    ...(hasFrames && { frames: frames.map((frame) => toFrame(frame, nodes)) }),
    ...(hasConnections && {
      connections: found.connections.map((connection) => toConnection(connection, kinds)),
    }),
  };
}

/** Nothing is drawn yet. */
function putEmptyDrawing(copy: WorkingCopy): Id {
  const id = createId('drw');
  const now = nowIso();
  copy.put('drawings', {
    id,
    content: JSON.stringify(EMPTY_DRAWING),
    preview: null,
    conflicts: '[]',
    plainText: '',
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

export function newBoard({ nodes = [], frames = [], type, ...draft }: NewBoard): Step<BoardAnswer> {
  const conceptIds = nodes.map(({ conceptId }) => conceptId);
  return {
    load: [
      none('boards'),
      none('boardNodes'),
      none('boardFrames'),
      withIds('topics', draft.topicIds),
      withIds('subpages', draft.subpageIds),
      withIds('concepts', conceptIds),
      select('relationships', isBetween(conceptIds)),
      all('relationshipTypes'),
    ],
    change: (copy) => {
      requireReferences(copy, 'topics', 'body.topicIds', draft.topicIds);
      requireSubpages(copy, 'boards', draft.subpageIds);
      requireReferences(copy, 'concepts', 'body.nodes', conceptIds);
      const drawingIds = type === 'drawing' ? [putEmptyDrawing(copy)] : [];
      const { id } = createBoard(copy, { ...draft, drawingIds });
      if (nodes.length > 0 || frames.length > 0) requireGraph(copy, id);
      for (const [conceptId, placement] of placeNodes(copy, [], nodes)) {
        addConceptToBoard(copy, id, conceptId, placement);
      }
      for (const frame of frames) draw(copy, id, frame);
      const isPlaced = [...nodes, ...frames].some(({ x }) => x !== undefined);
      if (frames.length > 0 && !isPlaced && nodes.length <= MOST_ARRANGED) {
        arrangeBoard(copy, id, rearrange(copy, id));
      }
      return toBoard(copy.found('boards', id));
    },
  };
}

export const addBoard = (editor: Editor, draft: NewBoard): Promise<BoardAnswer> =>
  edit(editor, newBoard(draft));

export const boardChange = (
  id: Id,
  { createdAt, updatedAt, hiddenConnectionIds, ...content }: BoardChange,
): RecordStep<'boards', BoardAnswer> => ({
  table: 'boards',
  id,
  load: [
    withIds('topics', content.topicIds),
    withIds('subpages', content.subpageIds),
    withIds('relationships', hiddenConnectionIds),
  ],
  change: (copy, board) => {
    requireReferences(copy, 'topics', 'body.topicIds', content.topicIds);
    requireSubpages(copy, 'boards', content.subpageIds);
    requireReferences(copy, 'relationships', 'body.hiddenConnectionIds', hiddenConnectionIds);
    if (hiddenConnectionIds?.length) requireGraph(copy, id);
    const patch = differing(board, { ...content, hiddenRelationshipIds: hiddenConnectionIds });
    if (patch) updateBoard(copy, id, patch);
    changeDates(copy, 'boards', id, { createdAt, updatedAt });
    return toBoard(copy.found('boards', id));
  },
});

export const changeBoard = (editor: Editor, id: Id, change: BoardChange): Promise<BoardAnswer> =>
  editRecord(editor, boardChange(id, change));

export const removalOfBoards = (ids: readonly Id[]): Removal => ({
  load: contentsOf(ids),
  change: (copy) => ids.forEach((id) => deleteBoard(copy, id)),
});

export const removeBoard = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'boards', id, removalOfBoards([id]));
