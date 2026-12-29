import {
  addConceptToBoard,
  removeNodesFromBoard,
  updateBoardNodes,
  type BoardNode,
  type Id,
  type NodePatch,
} from '@/domain';
import { isBetween } from '../connections/connections';
import { ApiError } from '../http/errors';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { editRecord, type Editor } from '../shared/edit';
import { requireReferences } from '../shared/references';
import { all, CURRENT_WORKSPACE, select, withIds } from '../shared/selection';
import type { RecordStep, Step } from '../shared/steps';
import { differing, type WorkingCopy } from '../shared/working-copy';
import { nodesOf, requireGraph } from './boards';
import { placeNodes, rearrange } from './placement';
import { toNode, type NewNode, type NodeChange, type NodesAnswer } from './schema';

const answerWith = (copy: WorkingCopy, boardId: Id, conceptIds: readonly Id[]): NodesAnswer => ({
  boardId,
  version: copy.found('boards', boardId).version,
  nodes: copy
    .list('boardNodes')
    .filter(({ conceptId }) => conceptIds.includes(conceptId))
    .map((node) => {
      const concept = JSON.stringify(copy.get('concepts', node.conceptId));
      return toNode({ value: node, also: { concept } });
    }),
});

/** A concept that is there already keeps its place, so that nothing moves that the user has arranged. */
export const newNodes = (
  boardId: Id,
  nodes: readonly NewNode[],
): RecordStep<'boards', NodesAnswer> => {
  const conceptIds = nodes.map(({ conceptId }) => conceptId);
  return {
    table: 'boards',
    id: boardId,
    load: [
      nodesOf([boardId]),
      withIds('concepts', conceptIds),
      // They are arranged by how they are connected, with room for the words.
      select('relationships', isBetween(conceptIds)),
      all('relationshipTypes'),
    ],
    change: (copy) => {
      if (nodes.length > 0) requireGraph(copy, boardId);
      requireReferences(copy, 'concepts', 'body.nodes', conceptIds);
      const existing = copy.list('boardNodes');
      const taken = new Set(existing.map(({ conceptId }) => conceptId));
      const missing = nodes.filter(({ conceptId }) => !taken.has(conceptId));
      for (const [conceptId, placement] of placeNodes(copy, existing, missing)) {
        addConceptToBoard(copy, boardId, conceptId, placement);
      }
      return answerWith(copy, boardId, conceptIds);
    },
  };
};

export const addNodes = (
  editor: Editor,
  boardId: Id,
  nodes: readonly NewNode[],
): Promise<NodesAnswer> => editRecord(editor, newNodes(boardId, nodes));

const nodeOf = (copy: WorkingCopy, boardId: Id, conceptId: Id): BoardNode => {
  const node = copy.list('boardNodes').find((candidate) => candidate.conceptId === conceptId);
  if (node) return node;
  throw new ApiError(
    'not_found',
    `The concept "${conceptId}" is not on this board. GET /boards/${boardId} lists what is there; nodes are named by the id of their concept`,
  );
};

export const nodeChanges = (
  boardId: Id,
  changes: readonly NodeChange[],
): RecordStep<'boards', NodesAnswer> => {
  const conceptIds = changes.map(({ conceptId }) => conceptId);
  return {
    table: 'boards',
    id: boardId,
    load: [nodesOf([boardId]), withIds('concepts', conceptIds)],
    change: (copy) => {
      const patches = changes.flatMap(({ conceptId, ...appearance }): NodePatch[] => {
        const node = nodeOf(copy, boardId, conceptId);
        const patch = differing(node, appearance);
        return patch ? [{ ...patch, id: node.id }] : [];
      });
      updateBoardNodes(copy, boardId, patches);
      return answerWith(copy, boardId, conceptIds);
    },
  };
};

export const changeNodes = (
  editor: Editor,
  boardId: Id,
  changes: readonly NodeChange[],
): Promise<NodesAnswer> => editRecord(editor, nodeChanges(boardId, changes));

/** Gives everything on the board a new place, also what the same step puts there. */
export const arrangement = (boardId: Id, newConceptIds: readonly Id[]): Step<void> => ({
  load: [
    nodesOf([boardId]),
    select(
      'relationships',
      isBetween({
        select: `SELECT concept_id FROM board_nodes INDEXED BY board_nodes_once_per_board
                 WHERE workspace_id = ${CURRENT_WORKSPACE} AND board_id = ?
                 UNION ALL SELECT value FROM json_each(?)`,
        values: [boardId, JSON.stringify(newConceptIds)],
      }),
    ),
    all('relationshipTypes'),
  ],
  change: (copy) => {
    requireGraph(copy, boardId);
    const hidden = copy.get('boards', boardId)?.hiddenRelationshipIds ?? [];
    updateBoardNodes(copy, boardId, rearrange(copy, copy.list('boardNodes'), hidden));
  },
});

export const removalOfNodes = (boardId: Id, conceptIds: readonly Id[]): Removal => ({
  load: [nodesOf([boardId])],
  change: (copy) =>
    removeNodesFromBoard(
      copy,
      boardId,
      conceptIds.map((conceptId) => nodeOf(copy, boardId, conceptId).id),
    ),
});

export const removeNode = (editor: Editor, boardId: Id, conceptId: Id): Promise<Deletion> =>
  removeRecord(editor, 'boards', boardId, removalOfNodes(boardId, [conceptId]));
