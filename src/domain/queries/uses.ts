import type { Concept } from '../entities/concept';
import type { Id } from '../entities/common';
import { ASKS_ABOUT_ID } from '../entities/relationship';
import type { Adjacency, Connection } from './graph';

/** What a text leads to, each of it once. */
export interface TextLead {
  conceptIds: readonly Id[];
  drawingIds: readonly Id[];
}

/** The same of a drawing. */
export interface DrawingLead {
  conceptIds: readonly Id[];
  /** As in `DrawingContent`. */
  format: string;
}

/** What is on the page of a concept. */
export interface PageLead {
  /** To which its text links. */
  linkedIds: readonly Id[];
  drawings: readonly (DrawingLead & { id: Id })[];
}

/** One place where a concept appears. What is on its own page is none. */
export type UsePlace =
  /** A drawing on the page of this concept, in which at least one node leads to it. */
  | { kind: 'drawing'; conceptId: Id; drawingId: Id }
  /** The page of this concept, which has at least one link to it. */
  | { kind: 'link'; conceptId: Id }
  /** A line, and the concept at its other end. */
  | { kind: 'line'; conceptId: Id; lineId: Id };

/** The pages that have a link or a drawing. A drawing that is not stored (any more) is on none. */
export function pageLeads(
  concepts: Iterable<Pick<Concept, 'id' | 'documentId'>>,
  texts: ReadonlyMap<Id, TextLead>,
  drawings: ReadonlyMap<Id, DrawingLead>,
): Map<Id, PageLead> {
  const pages = new Map<Id, PageLead>();
  for (const { id, documentId } of concepts) {
    const text = documentId && texts.get(documentId);
    if (!text) continue;
    pages.set(id, {
      linkedIds: text.conceptIds,
      drawings: text.drawingIds.flatMap((drawingId) => {
        const drawing = drawings.get(drawingId);
        return drawing ? [{ ...drawing, id: drawingId }] : [];
      }),
    });
  }
  return pages;
}

/** Where each concept appears in texts and drawings. The server says the same with SQL (`server/uses/places.ts`). */
export function findPlaces(pages: ReadonlyMap<Id, PageLead>): Map<Id, UsePlace[]> {
  const places = new Map<Id, UsePlace[]>();
  const add = (conceptId: Id, place: UsePlace) => {
    if (conceptId === place.conceptId) return;
    const list = places.get(conceptId);
    if (list) list.push(place);
    else places.set(conceptId, [place]);
  };
  for (const [page, { linkedIds, drawings }] of pages) {
    for (const id of linkedIds) add(id, { kind: 'link', conceptId: page });
    for (const { id: drawingId, conceptIds } of drawings) {
      for (const id of conceptIds) add(id, { kind: 'drawing', conceptId: page, drawingId });
    }
  }
  return places;
}

/** Without the pages that a question asks about: it stands in their text, and its line says the same. So it is there once. */
export const withoutAsked = <T extends UsePlace>(
  places: readonly T[],
  lines: readonly Connection[],
): T[] =>
  places.filter(
    ({ kind, conceptId }) =>
      kind !== 'link' ||
      !lines.some(
        ({ otherId, outgoing, relationship }) =>
          outgoing && otherId === conceptId && relationship.typeId === ASKS_ABOUT_ID,
      ),
  );

type Line = Extract<UsePlace, { kind: 'line' }>;
export const linesOfConcept = (lines: Adjacency, id: Id): Line[] =>
  (lines.get(id) ?? []).map(({ otherId, relationship }) => ({
    kind: 'line',
    conceptId: otherId,
    lineId: relationship.id,
  }));

/** Everything that says where concepts are used. */
export interface UsedConcepts {
  pages: ReadonlyMap<Id, PageLead>;
  places: ReadonlyMap<Id, readonly UsePlace[]>;
  lines: Adjacency;
}

/** A concept on a page that goes, or on that of another one that goes with it. */
export interface OnGoingPage {
  id: Id;
  /** On whose page it is found first. */
  pageOf: Id;
  goes: boolean;
  /** Where else it is used. Empty when it is only used here, and then it goes along, unless he has decided otherwise. */
  because: readonly UsePlace[];
}

/**
 * What happens to the concepts on the pages of these, when these are deleted: those that are only used there go along, with what is only used on their own pages, and so on. They come in
 * the order of the pages, each before those on its own page. What stays keeps everything on its page, so that is not in here.
 *
 * A line is no reason to stay when the concept at its other end is in here as well: on a graph, nearly all are connected, and otherwise a single one that is used elsewhere would keep the
 * rest. `decided` is what the user has chosen himself, true for what goes. It changes what becomes of others.
 */
export function onlyUsedHere(
  conceptIds: readonly Id[],
  { pages, places, lines }: UsedConcepts,
  decided: ReadonlyMap<Id, boolean> = new Map(),
): OnGoingPage[] {
  const starts = new Set(conceptIds);
  const onPageOf = (id: Id): Id[] => {
    const page = pages.get(id);
    return page ? [...page.linkedIds, ...page.drawings.flatMap((it) => it.conceptIds)] : [];
  };
  /** Everything on pages that go, and on whose it is found first. Goes on with those that `goes` says yes to. */
  const walk = (goes: (id: Id) => boolean): Map<Id, Id> => {
    const found = new Map<Id, Id>();
    const visit = (page: Id) => {
      const fresh = onPageOf(page).filter((id) => !starts.has(id) && !found.has(id));
      for (const id of fresh) found.set(id, page);
      return [...new Set(fresh)].filter(goes);
    };
    // No recursion, because nothing says how deep it is.
    const waiting = [...starts];
    for (let page = waiting.shift(); page !== undefined; page = waiting.shift()) {
      waiting.unshift(...visit(page));
    }
    return found;
  };

  // Begins with everything that can be reached, and takes away what is used elsewhere until nothing changes. So two that are only used by each other go.
  let going = new Set(walk((id) => decided.get(id) ?? true).keys());
  for (const [id, goes] of decided) if (!goes) going.delete(id);
  for (;;) {
    const found = walk((id) => going.has(id));
    const reasons = (id: Id): UsePlace[] => [
      ...(places.get(id) ?? []).filter(
        ({ conceptId }) =>
          !starts.has(conceptId) && !(going.has(conceptId) && found.has(conceptId)),
      ),
      ...linesOfConcept(lines, id).filter(
        ({ conceptId }) => !starts.has(conceptId) && !found.has(conceptId),
      ),
    ];
    const because = new Map([...found.keys()].map((id) => [id, reasons(id)]));
    const next = new Set(
      [...found.keys()].filter(
        (id) => going.has(id) && (decided.get(id) ?? because.get(id)!.length === 0),
      ),
    );
    if (next.size === going.size) {
      return [...found].map(([id, pageOf]) => ({
        id,
        pageOf,
        goes: going.has(id),
        because: because.get(id)!,
      }));
    }
    going = next;
  }
}
