import {
  addConceptToBoard,
  arrangeBoard,
  frameOf,
  putInFrame,
  removeNodesFromBoard,
  updateBoardNodes,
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
import { contentsOf, nodeOf, nodesOf, requireFrame, requireGraph } from './on-board';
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
      return toNode({ value: node, also: { concept } }, copy.list('boardFrames'));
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
      ...contentsOf([boardId]),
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
      putInFrames(copy, boardId, missing);
      return answerWith(copy, boardId, conceptIds);
    },
  };
};

/** Those that have a frame, but no place, get a free one there. A place that was sent has to be in the frame. */
function putInFrames(copy: WorkingCopy, boardId: Id, nodes: readonly NodeChange[]): void {
  const groups = Map.groupBy(
    nodes.filter(({ frameId }) => frameId !== undefined),
    ({ frameId }) => frameId!,
  );
  for (const [frameId, group] of groups) {
    if (frameId !== null) requireFrame(copy, boardId, frameId);
    const isPlaced = ({ x, y }: NodeChange) => x !== undefined || y !== undefined;
    const idOf = ({ conceptId }: NodeChange) => nodeOf(copy, boardId, conceptId).id;
    putInFrame(copy, boardId, frameId, group.filter((it) => !isPlaced(it)).map(idOf));
    if (frameId === null) continue;
    for (const node of group.filter(isPlaced)) {
      const frames = { get: (id: Id) => copy.get('boardFrames', id) };
      const placed = nodeOf(copy, boardId, node.conceptId);
      if (frameOf({ ...placed, frameId }, frames)) continue;
      throw new ApiError(
        'bad_request',
        `body.nodes: the middle of "${node.conceptId}" is not in the frame "${frameId}" at this place. Leave out x and y to have a place in it found`,
      );
    }
  }
}

export const addNodes = (
  editor: Editor,
  boardId: Id,
  nodes: readonly NewNode[],
): Promise<NodesAnswer> => editRecord(editor, newNodes(boardId, nodes));

export const nodeChanges = (
  boardId: Id,
  changes: readonly NodeChange[],
): RecordStep<'boards', NodesAnswer> => {
  const conceptIds = changes.map(({ conceptId }) => conceptId);
  return {
    table: 'boards',
    id: boardId,
    load: [...contentsOf([boardId]), withIds('concepts', conceptIds)],
    change: (copy) => {
      const patches = changes.flatMap(({ conceptId, ...appearance }): NodePatch[] => {
        const node = nodeOf(copy, boardId, conceptId);
        const { frameId, ...look } = appearance;
        const isMoved = look.x !== undefined || look.y !== undefined;
        const patch = differing(node, isMoved ? { ...look, frameId } : look);
        return patch ? [{ ...patch, id: node.id }] : [];
      });
      updateBoardNodes(copy, boardId, patches);
      putInFrames(copy, boardId, changes);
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
    ...contentsOf([boardId]),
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
    arrangeBoard(copy, boardId, rearrange(copy, boardId));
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
