import type { Board, BoardNode, Id } from '@/domain';

/** The boards about a topic; those that are only about this topic and the largest come first. */
export function topicBoards(
  topicId: Id,
  boards: Iterable<Board>,
  nodesByBoard: ReadonlyMap<Id, readonly BoardNode[]>,
): Board[] {
  const size = (board: Board) => nodesByBoard.get(board.id)?.length ?? 0;
  return [...boards]
    .filter((board) => board.topicIds.includes(topicId))
    .toSorted((a, b) => a.topicIds.length - b.topicIds.length || size(b) - size(a));
}
