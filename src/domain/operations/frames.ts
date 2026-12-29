import {
  MIN_FRAME_SIZE,
  withRoomForLines,
  type BoardFrame,
  type BoardNode,
  type Id,
} from '../entities';
import { createId, nowIso } from '../ids';
import type { Arrangement } from '../queries/frame-layout';
import { findSpotInFrame, frameOf, grownFor, isInside, withTitle } from '../queries/frames';
import { findFreeCenter } from '../queries/placement';
import type { Tx } from '../transaction';
import { updateBoardNodes, type NodePatch } from './boards';

type Look = Pick<BoardFrame, 'title' | 'color' | 'x' | 'y' | 'width' | 'height'>;
export type FramePatch = { id: Id } & Partial<Look>;

const framesOn = (tx: Tx, boardId: Id): BoardFrame[] =>
  tx.list('boardFrames').filter((frame) => frame.boardId === boardId);
const nodesOn = (tx: Tx, boardId: Id): BoardNode[] =>
  tx.list('boardNodes').filter((node) => node.boardId === boardId);
/** As high as it is drawn. */
const drawn = (tx: Tx, node: BoardNode): BoardNode =>
  withRoomForLines(node, tx.get('concepts', node.conceptId)?.title ?? '');

/** The nodes that are in a frame now, by the id of the frame. */
function membersOn(tx: Tx, boardId: Id): Map<Id | null, BoardNode[]> {
  const frames = new Map(framesOn(tx, boardId).map((frame) => [frame.id, frame]));
  return Map.groupBy(nodesOn(tx, boardId), (node) => frameOf(node, frames)?.id ?? null);
}

/** Draws a frame. What is inside and in no other frame belongs to it from now on, and also these nodes. */
export function createFrame(
  tx: Tx,
  boardId: Id,
  { title, color, x, y, width, height }: Look,
  nodeIds: readonly Id[] = [],
): BoardFrame | null {
  if (!tx.get('boards', boardId)) return null;
  const loose = membersOn(tx, boardId).get(null) ?? [];
  const now = nowIso();
  const frame: BoardFrame = {
    id: createId('frm'),
    boardId,
    title: title.trim(),
    color,
    x,
    y,
    width: Math.max(MIN_FRAME_SIZE.width, width),
    height: Math.max(MIN_FRAME_SIZE.height, height),
    createdAt: now,
    updatedAt: now,
  };
  tx.put('boardFrames', frame);
  const joining = new Set([
    ...nodeIds,
    ...loose.filter((node) => isInside(frame, node)).map(({ id }) => id),
  ]);
  updateBoardNodes(
    tx,
    boardId,
    [...joining].map((id) => ({ id, frameId: frame.id })),
  );
  tx.update('boards', boardId, { updatedAt: now });
  return frame;
}

/**
 * Changes frames. One that is only moved takes along what is in it. One that gets another size leaves everything where it is:
 * then what is inside belongs to it, unless it is in another frame, and what is outside does not any more.
 */
export function updateFrames(tx: Tx, boardId: Id, patches: readonly FramePatch[]): void {
  const members = membersOn(tx, boardId);
  const now = nowIso();
  for (const { id, ...patch } of patches) {
    const frame = tx.get('boardFrames', id);
    if (frame?.boardId !== boardId) continue;
    const next = { ...frame, ...patch, updatedAt: now };
    next.title = next.title.trim() || frame.title;
    next.width = Math.max(MIN_FRAME_SIZE.width, next.width);
    next.height = Math.max(MIN_FRAME_SIZE.height, next.height);
    tx.put('boardFrames', next);
    const own = members.get(id) ?? [];
    const [right, down] = [next.x - frame.x, next.y - frame.y];
    if (next.width !== frame.width || next.height !== frame.height) {
      const inside = [...own, ...(members.get(null) ?? [])].filter((node) => isInside(next, node));
      const staying = new Set(inside.map((node) => node.id));
      updateBoardNodes(tx, boardId, [
        ...inside
          .filter(({ frameId }) => frameId !== id)
          .map((node) => ({ id: node.id, frameId: id })),
        ...own
          .filter((node) => !staying.has(node.id))
          .map((node) => ({ id: node.id, frameId: null })),
      ]);
    } else if (right !== 0 || down !== 0) {
      updateBoardNodes(
        tx,
        boardId,
        own.map((node) => ({ id: node.id, x: node.x + right, y: node.y + down, frameId: id })),
      );
    }
  }
  if (patches.length > 0) tx.update('boards', boardId, { updatedAt: now });
}

/** Takes frames away. What was in them stays on the board, where it is. */
export function deleteFrames(tx: Tx, boardId: Id, ids: readonly Id[]): void {
  const doomed = new Set(ids.filter((id) => tx.get('boardFrames', id)?.boardId === boardId));
  if (doomed.size === 0) return;
  updateBoardNodes(
    tx,
    boardId,
    nodesOn(tx, boardId)
      .filter(({ frameId }) => frameId && doomed.has(frameId))
      .map(({ id }) => ({ id, frameId: null })),
  );
  for (const id of doomed) tx.remove('boardFrames', id);
  tx.update('boards', boardId, { updatedAt: nowIso() });
}

/**
 * Moves nodes to a free place in a frame, which gets larger when it is full, or with null to the nearest free place outside of
 * all frames. A node that is there already stays where it is.
 */
export function putInFrame(tx: Tx, boardId: Id, frameId: Id | null, nodeIds: readonly Id[]): void {
  const frames = framesOn(tx, boardId);
  const byId = new Map(frames.map((frame) => [frame.id, frame]));
  const target = frameId === null ? null : byId.get(frameId);
  if (target === undefined) return;
  const nodes = nodesOn(tx, boardId).map((node) => drawn(tx, node));
  const moving = nodes.filter(
    (node) => nodeIds.includes(node.id) && (frameOf(node, byId)?.id ?? null) !== frameId,
  );
  if (moving.length === 0) return;
  const others: Pick<BoardNode, 'x' | 'y' | 'width' | 'height'>[] = nodes.filter(
    (node) => !moving.includes(node),
  );
  if (!target) others.push(...frames.map(withTitle));
  let room: Pick<BoardFrame, 'x' | 'y' | 'width' | 'height'> | null = target;
  const patches = moving.map((node): NodePatch => {
    const { width, height } = node;
    let place: Pick<BoardNode, 'x' | 'y'>;
    if (room) {
      place = findSpotInFrame(room, others, node);
      room = grownFor(room, [{ ...place, width, height }]);
    } else {
      const middle = { x: node.x + width / 2, y: node.y + height / 2 };
      const { x, y } = findFreeCenter(others, middle, node);
      place = { x: x - width / 2, y: y - height / 2 };
    }
    others.push({ ...place, width, height });
    return { id: node.id, frameId, x: Math.round(place.x), y: Math.round(place.y) };
  });
  if (target && room) {
    const { x, y, width, height } = room;
    tx.update('boardFrames', target.id, { x, y, width, height, updatedAt: nowIso() });
  }
  updateBoardNodes(tx, boardId, patches);
}

/** Puts nodes and frames where a layout wants them. Which node is in which frame does not change by that. */
export function arrangeBoard(tx: Tx, boardId: Id, { nodes, frames }: Arrangement): void {
  const now = nowIso();
  for (const { id, x, y, width, height } of frames) {
    if (tx.get('boardFrames', id)?.boardId !== boardId) continue;
    tx.update('boardFrames', id, { x, y, width, height, updatedAt: now });
  }
  updateBoardNodes(tx, boardId, nodes);
}
