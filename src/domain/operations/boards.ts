import {
  DEFAULT_NODE_SIZE,
  drawingOf,
  MIN_NODE_SIZE,
  withRoomForLines,
  type Board,
  type BoardNode,
  type Id,
  type ManagedFields,
} from '../entities';
import { around, belowAll, findFreeCenter, middleOf } from '../queries/placement';
import { createId, nowIso } from '../ids';
import { frameAt, withTitle } from '../queries/frames';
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
    drawingIds: [],
    isMindmap: false,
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

/** Deletes the board with its nodes and frames. The concepts themselves are never touched. */
export function deleteBoard(tx: Tx, id: Id): void {
  for (const node of tx.list('boardNodes')) {
    if (node.boardId === id) tx.remove('boardNodes', node.id);
  }
  for (const frame of tx.list('boardFrames')) {
    if (frame.boardId === id) tx.remove('boardFrames', frame.id);
  }
  tx.remove('boards', id);
}

export type NodePlacement = Pick<BoardNode, 'x' | 'y'> &
  Partial<Pick<BoardNode, 'width' | 'height' | 'shape' | 'color' | 'frameId'>>;

/** The frame that a box belongs to when it is put at this place. */
const frameIdAt = (tx: Tx, boardId: Id, box: Pick<BoardNode, 'x' | 'y' | 'width' | 'height'>) =>
  frameAt(
    tx.list('boardFrames').filter((frame) => frame.boardId === boardId),
    box,
  )?.id ?? null;

/**
 * Places a concept on a board, and in the frame that is there. A concept that is already on the board keeps its existing node.
 * On a drawing nobody would see it, so nothing happens there.
 */
export function addConceptToBoard(
  tx: Tx,
  boardId: Id,
  conceptId: Id,
  placement: NodePlacement,
): BoardNode | null {
  const board = tx.get('boards', boardId);
  if (!board || drawingOf(board) || !tx.get('concepts', conceptId)) return null;
  const existing = tx
    .list('boardNodes')
    .find((node) => node.boardId === boardId && node.conceptId === conceptId);
  if (existing) return existing;
  const now = nowIso();
  const size = { ...DEFAULT_NODE_SIZE, ...placement };
  const node: BoardNode = {
    shape: 'rounded',
    color: null,
    ...size,
    frameId: placement.frameId === undefined ? frameIdAt(tx, boardId, size) : placement.frameId,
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

/** Concepts as they stand on a board, to be placed on another one in the same arrangement. */
export interface CopiedConcepts {
  nodes: readonly Pick<
    BoardNode,
    'conceptId' | 'x' | 'y' | 'width' | 'height' | 'shape' | 'color'
  >[];
  /** The connections between them that their board does not draw. */
  hiddenRelationshipIds: readonly Id[];
}

export function copyConcepts(
  { hiddenRelationshipIds }: Pick<Board, 'hiddenRelationshipIds'>,
  nodes: readonly BoardNode[],
): CopiedConcepts {
  return {
    nodes: nodes.map(({ conceptId, x, y, width, height, shape, color }) => ({
      conceptId,
      x,
      y,
      width,
      height,
      shape,
      color,
    })),
    hiddenRelationshipIds,
  };
}

/** What became of each concept that was pasted. */
export interface PastedConcepts {
  /** Their nodes. */
  placed: Id[];
  /** The nodes of those that were on the board already, and stay as they were. */
  present: Id[];
  /** How many do not exist any more. */
  missing: number;
}

/**
 * Places copied concepts together: around `center`, or as near to it as they cover nothing, and without a center below
 * everything else. They are the same concepts, so only their places and looks are new.
 */
export function pasteConcepts(
  tx: Tx,
  boardId: Id,
  { nodes, hiddenRelationshipIds }: CopiedConcepts,
  center?: Pick<BoardNode, 'x' | 'y'>,
  /** What is drawn on the board without being a part of it. */
  others: readonly Pick<BoardNode, 'x' | 'y' | 'width' | 'height'>[] = [],
): PastedConcepts {
  const onBoard = new Map(
    tx
      .list('boardNodes')
      .flatMap((node) => (node.boardId === boardId ? [[node.conceptId, node]] : [])),
  );
  // As high as they are drawn, or others would be placed on their last lines.
  const drawn = <T extends { conceptId: Id; height: number }>(node: T): T =>
    withRoomForLines(node, tx.get('concepts', node.conceptId)?.title ?? '');
  const existing = nodes.filter(({ conceptId }) => tx.get('concepts', conceptId));
  const present = existing.flatMap(({ conceptId }) => onBoard.get(conceptId)?.id ?? []);
  const added = existing.filter(({ conceptId }) => !onBoard.has(conceptId));
  const result = { placed: [], present, missing: nodes.length - existing.length };
  if (added.length === 0) return result;

  const group = around(added.map(drawn));
  // Without a place, nobody sees a frame that they would fall into.
  const frames = center ? [] : tx.list('boardFrames').filter((frame) => frame.boardId === boardId);
  const obstacles = [...[...onBoard.values()].map(drawn), ...frames.map(withTitle), ...others];
  const free = center
    ? findFreeCenter(obstacles, center, group)
    : middleOf({ ...group, ...belowAll(obstacles) });
  const right = Math.round(free.x - group.x - group.width / 2);
  const down = Math.round(free.y - group.y - group.height / 2);
  const placed = added.flatMap(
    (node) =>
      addConceptToBoard(tx, boardId, node.conceptId, {
        ...node,
        x: node.x + right,
        y: node.y + down,
      })?.id ?? [],
  );
  const isNew = new Set(added.map(({ conceptId }) => conceptId));
  const isThere = new Set([...isNew, ...onBoard.keys()]);
  const hidden = hiddenRelationshipIds.filter((id) => {
    const { sourceId = '', targetId = '' } = tx.get('relationships', id) ?? {};
    const isShown = isThere.has(sourceId) && isThere.has(targetId);
    return isShown && (isNew.has(sourceId) || isNew.has(targetId));
  });
  setRelationshipsHidden(tx, boardId, hidden, true);
  return { ...result, placed };
}

export type NodePatch = { id: Id } & Partial<
  Pick<BoardNode, 'x' | 'y' | 'width' | 'height' | 'shape' | 'color' | 'frameId'>
>;

/**
 * Moves, resizes or restyles any number of nodes in one step. A node that is moved belongs to the frame where it is then, unless
 * the patch says to which.
 */
export function updateBoardNodes(tx: Tx, boardId: Id, patches: readonly NodePatch[]): void {
  if (patches.length === 0) return;
  const now = nowIso();
  for (const { id, ...patch } of patches) {
    const node = tx.get('boardNodes', id);
    if (node?.boardId !== boardId) continue;
    if (patch.width !== undefined) patch.width = Math.max(MIN_NODE_SIZE.width, patch.width);
    if (patch.height !== undefined) patch.height = Math.max(MIN_NODE_SIZE.height, patch.height);
    const isMoved = patch.x !== undefined || patch.y !== undefined;
    if (isMoved && patch.frameId === undefined) {
      patch.frameId = frameIdAt(tx, boardId, { ...node, ...patch });
    }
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
