import type { Id } from '@/domain';
import { belongsTo, select } from '../shared/selection';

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
