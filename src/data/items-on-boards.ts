import { useShallow } from 'zustand/react/shallow';
import { drawingOf, itemsOnBoards, type Id } from '@/domain';
import { retryDrawing, useDrawings } from './drawings';
import { useEntities, type EntityState } from './entity-store';
import { selectNodesByBoard } from './indexes';

export interface ItemsOnBoards {
  ids: ReadonlySet<Id>;
  /** What is on a board that is a drawing is only known when that was loaded. */
  isLoading: boolean;
  /** The boards of which nobody can say now what is on them. */
  failed: readonly Id[];
  retry: () => void;
}

/**
 * The concepts and questions on some boards, for the search. `readLinkedConcepts` and `findOnlyHere` are something else: they are there for what must not be
 * missed when something is deleted, so they read every drawing anew and fail when one cannot be read.
 */
export function useItemsOnBoards(boardIds: readonly Id[]): ItemsOnBoards {
  const nodes = useEntities(selectNodesByBoard);
  const boards = useEntities((state) => state.boards);
  const drawings = useEntities(useShallow((state) => boardIds.flatMap(drawingIn(state.boards))));
  const entries = useDrawings(drawings);
  const failed = drawings.filter((_, index) => entries[index]?.status === 'error');
  return {
    ids: itemsOnBoards(
      boardIds.flatMap((id) => nodes.get(id) ?? []),
      entries.flatMap((entry) => (entry.status === 'ready' ? [entry.value.content] : [])),
    ),
    isLoading: entries.some(({ status }) => status === 'loading'),
    failed: boardIds.filter((id) => drawingIn(boards)(id).some((of) => failed.includes(of))),
    retry: () => failed.forEach(retryDrawing),
  };
}

const drawingIn = (boards: EntityState['boards']) => (id: Id) => {
  const board = boards.get(id);
  return [(board && drawingOf(board)) ?? []].flat();
};
