import type { PlaceToLookAt } from '@/contract';
import {
  findPlaces,
  GRAPH_FORMAT,
  linesOfConcept,
  onlyUsedHere,
  pageLeads,
  withoutAsked,
  type Adjacency,
  type Concept,
  type DrawingLead,
  type Id,
  type OnGoingPage,
  type PageLead,
  type TextLead,
  type UsedConcepts,
  type UsePlace,
} from '@/domain';
import { memoizeLatest } from '@/shared/lib/memoize';
import { useEntities, type EntityState } from './entity-store';
import { selectAdjacency } from './indexes';
import { readLeadsNow, useLeads, type KnownLeads } from './leads';
import { getGateway, persistence } from './persistence';
import { checkOrFail } from './sync';

/** One place where a concept appears. What is on its own page is none. */
export type Use =
  /**
   * A drawing on the page of this concept, in which at least one node points to it. The first one is this node. Null when only another version of the drawing has it, between
   * which nobody has chosen yet.
   */
  | { kind: 'drawing'; conceptId: Id; drawingId: Id; nodeId: Id | null }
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
  /** Whether there is any drawing on its page. */
  hasDrawing: (conceptId: Id) => boolean;
  /**
   * False as long as the server has not said what is in texts and drawings: then `countOf` counts only lines. So never say "used nowhere" before this is true. Lines are
   * always as they are right now; the rest follows a moment after something was saved.
   */
  isComplete: boolean;
}

const pagesOf = memoizeLatest(
  (
    concepts: ReadonlyMap<Id, Concept>,
    texts: ReadonlyMap<Id, TextLead>,
    drawings: ReadonlyMap<Id, DrawingLead>,
  ) => pageLeads(concepts.values(), texts, drawings),
);
const placesOf = memoizeLatest(findPlaces);

function usedConcepts(
  state: Pick<EntityState, 'concepts' | 'relationships'>,
  { texts, drawings }: KnownLeads,
): UsedConcepts {
  const pages = pagesOf(state.concepts, texts, drawings);
  return { pages, places: placesOf(pages), lines: selectAdjacency(state) };
}

const usesIn = memoizeLatest(
  (
    pages: ReadonlyMap<Id, PageLead>,
    places: ReadonlyMap<Id, readonly UsePlace[]>,
    lines: Adjacency,
    isComplete: boolean,
  ): Uses => ({
    countOf: (id) => {
      const [own, others] = [lines.get(id) ?? [], places.get(id) ?? []];
      return withoutAsked(others, own).length + own.length;
    },
    hasGraph: (id) =>
      pages.get(id)?.drawings.some(({ format }) => format === GRAPH_FORMAT) ?? false,
    hasDrawing: (id) => (pages.get(id)?.drawings.length ?? 0) > 0,
    isComplete,
  }),
);

/**
 * Whether a drawing on its page leads to other concepts, as far as this tab knows: then deleting it leaves the question what goes along. Right after something was drawn, or
 * without a connection, it can be false by mistake.
 */
export function drawsConcepts(conceptId: Id): boolean {
  const state = useEntities.getState();
  const { pages } = usedConcepts(state, useLeads.getState());
  return (pages.get(conceptId)?.drawings ?? []).some(({ conceptIds }) =>
    conceptIds.some((id) => id !== conceptId && state.concepts.has(id)),
  );
}

function usesAt(state: Pick<EntityState, 'concepts' | 'relationships'>, known: KnownLeads): Uses {
  const { pages, places, lines } = usedConcepts(state, known);
  return usesIn(pages, places, lines, known.position !== null);
}

/** The same object until something changes, so it can be used for filters and sorting. */
export function useUses(): Uses {
  const concepts = useEntities((state) => state.concepts);
  const relationships = useEntities((state) => state.relationships);
  return usesAt({ concepts, relationships }, useLeads());
}

/** The same for an action that only needs it at this moment. */
export const currentUses = (): Uses => usesAt(useEntities.getState(), useLeads.getState());

/**
 * Everything that is used, as it is right now. What is used nowhere else is deleted, so everything has to be saved before, and what others have changed has to be here. It fails when
 * that is not possible: a link that nobody knows of could be the reason to keep a concept.
 */
async function readUsedConcepts(): Promise<UsedConcepts & { concepts: ReadonlyMap<Id, Concept> }> {
  if (!(await persistence.flush())) {
    throw new Error(
      'This needs a connection, and your latest changes could not be saved: a link in them may lead to one of these concepts.',
    );
  }
  await checkOrFail();
  await readLeadsNow();
  const state = useEntities.getState();
  return { ...usedConcepts(state, useLeads.getState()), concepts: state.concepts };
}

/**
 * Where exactly some concepts appear. It saves first and asks the server each time, and fails when something cannot be read instead of leaving it out, because what is used
 * nowhere else is deleted. Every concept that was asked for is in the answer, also with an empty list.
 */
export async function usesOf(conceptIds: readonly Id[]): Promise<ReadonlyMap<Id, readonly Use[]>> {
  const { concepts, places, lines } = await readUsedConcepts();
  const wanted = conceptIds.flatMap((id) => (places.get(id) ?? []).map((place) => ({ id, place })));
  const lookAt = wanted.map(({ id, place }): PlaceToLookAt =>
    place.kind === 'drawing'
      ? { table: 'drawings', id: place.drawingId, conceptId: id }
      : { table: 'documents', id: concepts.get(place.conceptId)!.documentId!, conceptId: id },
  );
  const parts = lookAt.length > 0 ? await getGateway().findParts(lookAt) : [];
  const uses = new Map<Id, Use[]>(conceptIds.map((id) => [id, []]));
  wanted.forEach(({ id, place }, index) => {
    const part = parts[index] ?? null;
    if (place.kind === 'drawing') uses.get(id)!.push({ ...place, nodeId: part });
    // Without a block, somebody has taken the link away in this moment.
    if (place.kind === 'link' && part) uses.get(id)!.push({ ...place, blockId: part });
  });
  for (const [id, list] of uses) list.push(...linesOfConcept(lines, id));
  return uses;
}

/** A concept that is on the page of one that is deleted, or on that of another one that goes along. */
export interface OnlyUsedHere extends Omit<OnGoingPage, 'id'> {
  concept: Concept;
  /** There is something on its page besides drawings, which would be lost. */
  hasText: boolean;
  hasDrawing: boolean;
}

/**
 * For deleting concepts: everything on their pages and deeper, each with whether it goes along because it is only used there, or stays and why. It asks the server once, and returns a
 * function, because what goes along depends on what he chooses: when he keeps one, everything on its page stays as well. `decided` has his choices, true for what goes.
 */
export async function findOnlyUsedHere(
  conceptIds: readonly Id[],
): Promise<(decided?: ReadonlyMap<Id, boolean>) => OnlyUsedHere[]> {
  const { concepts, ...used } = await readUsedConcepts();
  const starts = conceptIds.filter((id) => concepts.has(id));
  const find = (decided?: ReadonlyMap<Id, boolean>) =>
    onlyUsedHere(starts, used, decided).flatMap(({ id, ...rest }) => {
      const concept = concepts.get(id);
      return concept ? [{ ...rest, concept }] : [];
    });
  // When all of it goes, everything is in here that he could ever see.
  const everything = find(new Map([...concepts.keys()].map((id) => [id, true])));
  const documentIds = everything.flatMap(({ concept }) => concept.documentId ?? []);
  const written = new Set(
    documentIds.length > 0 ? await getGateway().findWritten(documentIds) : [],
  );
  return (decided) =>
    find(decided).map((item) => ({
      ...item,
      hasText: written.has(item.concept.documentId ?? ''),
      hasDrawing: (used.pages.get(item.concept.id)?.drawings.length ?? 0) > 0,
    }));
}
