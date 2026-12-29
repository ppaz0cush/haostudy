import { drawingOf, type BoardFrame, type BoardNode, type Id } from '@/domain';
import { ApiError } from '../http/errors';
import { belongsTo, select } from '../shared/selection';
import { requireRecord } from '../shared/references';
import type { WorkingCopy } from '../shared/working-copy';

export const nodesOf = (boardIds: readonly Id[]) =>
  select(
    'boardNodes',
    belongsTo(boardIds, 'board_nodes_once_per_board'),
    'ORDER BY t.y, t.x, t.id',
  );

export const framesOf = (boardIds: readonly Id[]) =>
  select('boardFrames', belongsTo(boardIds, 'board_frames_by_board'), 'ORDER BY t.y, t.x, t.id');

/** Everything that the rules about places on a board look at. */
export const contentsOf = (boardIds: readonly Id[]) => [nodesOf(boardIds), framesOf(boardIds)];

/** The place of a concept on a board whose nodes were loaded. */
export function nodeOf(copy: WorkingCopy, boardId: Id, conceptId: Id): BoardNode {
  const node = copy
    .list('boardNodes')
    .find((candidate) => candidate.boardId === boardId && candidate.conceptId === conceptId);
  if (node) return node;
  throw new ApiError(
    'not_found',
    `The concept "${conceptId}" is not on this board. GET /boards/${boardId} lists what is there; nodes are named by the id of their concept`,
  );
}

export function requireFrame(copy: WorkingCopy, boardId: Id, id: Id): BoardFrame {
  const frame = copy.get('boardFrames', id);
  if (frame?.boardId === boardId) return frame;
  throw new ApiError(
    'not_found',
    `There is no frame "${id}" on this board. GET /boards/${boardId} lists its frames`,
  );
}

/** Concepts can only be on a graph. On a drawing, nobody would see them. */
export function requireGraph(copy: WorkingCopy, id: Id): void {
  const drawingId = drawingOf(requireRecord(copy, 'boards', id));
  if (!drawingId) return;
  throw new ApiError(
    'bad_request',
    `The board "${id}" is a drawing, so no concepts can be put on it and nothing can be arranged. PATCH /drawings/${drawingId} draws on it, and a shape can link to a concept`,
  );
}
