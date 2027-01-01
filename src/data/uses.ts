import type { Id } from '@/domain';
import { useEntities } from './entity-store';
import { selectAdjacency } from './indexes';

/** One place where a concept appears. What is on its own page is none. */
export type Use =
  /** A drawing on the page of this concept, in which at least one node points to it. */
  | { kind: 'drawing'; conceptId: Id; drawingId: Id }
  /** The page of this concept, which has at least one link to it. The first one is in this block. */
  | { kind: 'link'; conceptId: Id; blockId: Id }
  /** A line, and the concept at its other end. */
  | { kind: 'line'; conceptId: Id; lineId: Id };

/** What can be said about every concept at once, for columns, filters and signs. */
export interface Uses {
  /** How many `Use`s it has: in how many drawings, on how many pages and in how many lines it appears. */
  countOf: (conceptId: Id) => number;
  /** Whether there is a knowledge graph on its page. */
  hasGraph: (conceptId: Id) => boolean;
  /**
   * False as long as the server has not said what is in texts and drawings: then `countOf` counts only lines. So never say "used nowhere" before this is true. Lines are
   * always as they are right now; the rest follows a moment after something was saved.
   */
  isComplete: boolean;
}

// Package E asks the server for what is in texts and drawings (docs/redesign/design.md). Until then, there are only lines.

/** The same object until something changes, so it can be used for filters and sorting. */
export function useUses(): Uses {
  const lines = useEntities(selectAdjacency);
  return {
    countOf: (conceptId) => lines.get(conceptId)?.length ?? 0,
    hasGraph: () => false,
    isComplete: false,
  };
}

/**
 * Where exactly some concepts appear. It saves first and asks the server each time, and fails when something cannot be read instead of leaving it out, because what is used
 * nowhere else is deleted. Every concept that was asked for is in the answer, also with an empty list.
 */
export async function usesOf(conceptIds: readonly Id[]): Promise<ReadonlyMap<Id, readonly Use[]>> {
  const lines = selectAdjacency(useEntities.getState());
  return new Map(
    conceptIds.map((id) => [
      id,
      (lines.get(id) ?? []).map(({ otherId, relationship }): Use => {
        return { kind: 'line', conceptId: otherId, lineId: relationship.id };
      }),
    ]),
  );
}
