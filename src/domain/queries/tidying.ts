import { drawingOf, type Board, type BoardNode, type Concept, type Id } from '../entities';

/** What there is in Draft, for deciding what stays. */
export interface Contents {
  boards: readonly Board[];
  nodes: readonly BoardNode[];
  concepts: readonly Concept[];
  /** The concepts that the shapes of a drawing lead to, by the id of the drawing. */
  linked: ReadonlyMap<Id, readonly Id[]>;
}

/** The concepts on boards with the priority High. On a board that is a drawing, these are the ones that its shapes lead to. */
export function conceptsOnHighBoards({ boards, nodes, linked }: Omit<Contents, 'concepts'>) {
  const high = boards.filter(({ priority }) => priority === 'high');
  const highIds = new Set(high.map(({ id }) => id));
  return new Set<Id>([
    ...nodes.flatMap(({ boardId, conceptId }) => (highIds.has(boardId) ? [conceptId] : [])),
    ...high.flatMap((board) => linked.get(drawingOf(board) ?? '') ?? []),
  ]);
}

/**
 * What "Clean up" takes away: every board that is not High, and every concept that is neither High nor on a board that is. It does not matter whether the concepts
 * were marked before, because those on a High board stay in any case.
 */
export function whatGoes(contents: Contents): { boards: Board[]; concepts: Concept[] } {
  const needed = conceptsOnHighBoards(contents);
  return {
    boards: contents.boards.filter(({ priority }) => priority !== 'high'),
    concepts: contents.concepts.filter(
      ({ id, priority }) => priority !== 'high' && !needed.has(id),
    ),
  };
}
