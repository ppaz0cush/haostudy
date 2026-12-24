import type { Id } from '@/domain';
import type { Box } from '@/features/graph-canvas';

/**
 * A temporary way of looking at a board. Nothing here is saved, which guarantees that looking
 * around never changes the layout someone arranged by hand.
 */
export type BoardView =
  | { kind: 'all' }
  | { kind: 'focus'; conceptIds: readonly Id[]; hops: number; hideOthers: boolean }
  | { kind: 'unconnected'; hideOthers: boolean };

export const ALL: BoardView = { kind: 'all' };

/** Connected concepts from outside the board, shown next to the concept they belong to. */
export interface Suggestion extends Box {
  conceptId: Id;
  from: Id;
}

export const MAX_SUGGESTIONS = 14;
