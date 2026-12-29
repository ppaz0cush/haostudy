import {
  DEFAULT_NODE_SIZE,
  MIN_NODE_SIZE,
  type Board,
  type BoardNode,
  type Id,
  type ManagedFields,
} from '../entities';
import { createId, nowIso } from '../ids';
import type { Tx } from '../transaction';

export type BoardPatch = Partial<Omit<Board, ManagedFields>>;

/** Creates a board, optionally with concepts that are placed on it right away. */
export function createBoard(
  tx: Tx,
  draft: Pick<Board, 'name'> & BoardPatch,
  concepts: ReadonlyMap<Id, NodePlacement> = new Map(),
): Board {
  const now = nowIso();
  const board: Board = {
    description: '',
    topicIds: [],
    subpageIds: [],
    priority: 'low',
    hiddenRelationshipIds: [],
    ...draft,
    name: draft.name.trim(),
    id: createId('brd'),
    createdAt: now,
    updatedAt: now,
    datesSetAt: null,
  };
  tx.put('boards', board);
  for (const [conceptId, placement] of concepts) {
    addConceptToBoard(tx, board.id, conceptId, placement);
  }
  return board;
}

export function updateBoard(tx: Tx, id: Id, patch: BoardPatch): void {
  tx.update('boards', id, { ...patch, updatedAt: nowIso() });
}

/** Deletes the board and its nodes. The concepts themselves are never touched. */
export function deleteBoard(tx: Tx, id: Id): void {
  for (const node of tx.list('boardNodes')) {
    if (node.boardId === id) tx.remove('boardNodes', node.id);
  }
  tx.remove('boards', id);
}

export type NodePlacement = Pick<BoardNode, 'x' | 'y'> &
  Partial<Pick<BoardNode, 'width' | 'height' | 'shape' | 'color'>>;

/** Places a concept on a board. A concept that is already there keeps its existing node. */
export function addConceptToBoard(
  tx: Tx,
  boardId: Id,
  conceptId: Id,
  placement: NodePlacement,
): BoardNode | null {
  if (!tx.get('boards', boardId) || !tx.get('concepts', conceptId)) return null;
  const existing = tx
    .list('boardNodes')
    .find((node) => node.boardId === boardId && node.conceptId === conceptId);
  if (existing) return existing;
  const now = nowIso();
  const node: BoardNode = {
    shape: 'rounded',
    color: null,
    ...DEFAULT_NODE_SIZE,
    ...placement,
    id: createId('nod'),
    boardId,
    conceptId,
    createdAt: now,
    updatedAt: now,
  };
  tx.put('boardNodes', node);
  tx.update('boards', boardId, { updatedAt: now });
  return node;
}

export type NodePatch = { id: Id } & Partial<
  Pick<BoardNode, 'x' | 'y' | 'width' | 'height' | 'shape' | 'color'>
>;

/** Moves, resizes or restyles any number of nodes in one step. */
export function updateBoardNodes(tx: Tx, boardId: Id, patches: readonly NodePatch[]): void {
  if (patches.length === 0) return;
  const now = nowIso();
  for (const { id, ...patch } of patches) {
    if (tx.get('boardNodes', id)?.boardId !== boardId) continue;
    if (patch.width !== undefined) patch.width = Math.max(MIN_NODE_SIZE.width, patch.width);
    if (patch.height !== undefined) patch.height = Math.max(MIN_NODE_SIZE.height, patch.height);
    tx.update('boardNodes', id, { ...patch, updatedAt: now });
  }
  tx.update('boards', boardId, { updatedAt: now });
}

/** Removes the visual representation only. */
export function removeNodesFromBoard(tx: Tx, boardId: Id, nodeIds: readonly Id[]): void {
  if (nodeIds.length === 0) return;
  for (const id of nodeIds) {
    if (tx.get('boardNodes', id)?.boardId === boardId) tx.remove('boardNodes', id);
  }
  tx.update('boards', boardId, { updatedAt: nowIso() });
}

export function setRelationshipsHidden(
  tx: Tx,
  boardId: Id,
  relationshipIds: readonly Id[],
  hidden: boolean,
): void {
  const board = tx.get('boards', boardId);
  if (!board) return;
  const next = new Set(board.hiddenRelationshipIds);
  for (const id of relationshipIds) {
    if (hidden) next.add(id);
    else next.delete(id);
  }
  if (next.size === board.hiddenRelationshipIds.length) return;
  updateBoard(tx, boardId, { hiddenRelationshipIds: [...next] });
}
