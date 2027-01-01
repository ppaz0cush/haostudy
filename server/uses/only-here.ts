import { buildAdjacency, onlyUsedHere, type Id, type PageLead, type UsePlace } from '@/domain';
import { touches } from '../lines/lines';
import { read } from '../shared/read';
import { notFound } from '../shared/references';
import { CURRENT_WORKSPACE, select, withIds } from '../shared/selection';
import { findDrawn, findWritten, PLACES } from './places';
import { bringUpToDate } from './table';

/** A concept that would go, or one on its page that would stay. */
interface Affected {
  id: Id;
  title: string;
  /** There is something on its page besides drawings. */
  hasText: boolean;
  hasDrawing: boolean;
  /** Where else it is used, as the end of “It stays because …”. Empty for what goes. */
  because: string[];
}

interface PlaceRow {
  conceptId: Id;
  pageId: Id;
  drawingId: Id | null;
  format: string | null;
}

/** All concepts that can be reached from the pages of these, through links and drawings. */
const REACHED = `WITH RECURSIVE leads AS MATERIALIZED (SELECT DISTINCT page_id, concept_id FROM (${PLACES})),
  reached(id) AS (
    SELECT value FROM json_each(?1)
    UNION SELECT l.concept_id FROM reached r CROSS JOIN leads l ON l.page_id = r.id
  ) SELECT id FROM reached`;

const AROUND = `SELECT p.concept_id AS conceptId, p.page_id AS pageId, p.drawing_id AS drawingId, u.format
  FROM (${PLACES}) p LEFT JOIN uses u ON u.workspace_id = ${CURRENT_WORKSPACE} AND u.table_name = 'drawings' AND u.record_id = p.drawing_id
  WHERE p.page_id IN (SELECT value FROM json_each(?1)) OR p.concept_id IN (SELECT value FROM json_each(?1))`;

/**
 * For deleting concepts: what goes along because it is only used on their pages, and what on them stays, with the reason. The rule is in the domain (`onlyUsedHere`), and the dialog of the
 * app asks the same one. `keep` are those that the user wants to keep in any case: what is on their pages stays as well then.
 */
export async function findOnlyUsedHere(
  db: D1Database,
  conceptIds: readonly Id[],
  keep: readonly Id[] = [],
): Promise<{ goes: Affected[]; stays: Affected[] }> {
  const steps = bringUpToDate(db);
  const found = await db.batch([...steps, db.prepare(REACHED).bind(JSON.stringify(conceptIds))]);
  const ids = (found.at(-1)!.results as { id: Id }[]).map(({ id }) => id);
  const [{ results: places }, { lines }] = await Promise.all([
    db.prepare(AROUND).bind(JSON.stringify(ids)).all<PlaceRow>(),
    read(db, { lines: select('relationships', touches(ids)) }),
  ]);
  const named = new Set([
    ...ids,
    ...places.map(({ pageId }) => pageId),
    ...lines.flatMap(({ value }) => [value.sourceId, value.targetId]),
  ]);
  const { concepts } = await read(db, { concepts: withIds('concepts', [...named]) });
  const conceptOf = new Map(concepts.map(({ id, value }) => [id, value]));
  const missing = conceptIds.find((id) => !conceptOf.has(id));
  if (missing !== undefined) throw notFound('concepts', missing);

  const used = {
    pages: pagesFrom(places),
    places: placesFrom(places),
    lines: buildAdjacency(lines.map(({ value }) => value)),
  };
  const decided = new Map(keep.map((id) => [id, false]));
  const along = onlyUsedHere(conceptIds, used, decided).filter(({ id }) => conceptOf.has(id));
  const pages = [...conceptIds, ...along.map(({ id }) => id)];
  const documentIds = pages.flatMap((id) => conceptOf.get(id)?.documentId ?? []);
  const [written, drawn] = (
    await Promise.all([findWritten(db, documentIds), findDrawn(db, documentIds)])
  ).map((all) => new Set(all)) as [Set<Id>, Set<Id>];
  const titleOf = (id: Id) => `"${conceptOf.get(id)?.title ?? id}"`;
  const describe = (id: Id, because: readonly UsePlace[] = []): Affected => {
    const { title, documentId } = conceptOf.get(id)!;
    return {
      id,
      title,
      hasText: written.has(documentId ?? ''),
      hasDrawing: drawn.has(documentId ?? ''),
      because: because.map((place) =>
        place.kind === 'drawing'
          ? `it is in a drawing on the page of ${titleOf(place.conceptId)}`
          : place.kind === 'link'
            ? `the page of ${titleOf(place.conceptId)} links to it`
            : `a line joins it with ${titleOf(place.conceptId)}`,
      ),
    };
  };
  return {
    goes: [
      ...conceptIds.map((id) => describe(id)),
      ...along.filter(({ goes }) => goes).map(({ id }) => describe(id)),
    ],
    stays: along
      .filter(({ goes }) => !goes)
      .map(({ id, because }) => {
        const told = describe(id, because);
        return keep.includes(id)
          ? { ...told, because: ['the user wants to keep it', ...told.because] }
          : told;
      }),
  };
}

function pagesFrom(rows: readonly PlaceRow[]): Map<Id, PageLead> {
  return new Map(
    [...Map.groupBy(rows, ({ pageId }) => pageId)].map(([page, on]) => {
      const drawn = Map.groupBy(
        on.filter(({ drawingId }) => drawingId !== null),
        ({ drawingId }) => drawingId!,
      );
      return [
        page,
        {
          linkedIds: on.flatMap(({ conceptId, drawingId }) =>
            drawingId === null ? conceptId : [],
          ),
          drawings: [...drawn].map(([id, nodes]) => ({
            id,
            conceptIds: nodes.map(({ conceptId }) => conceptId),
            format: nodes[0]!.format ?? '',
          })),
        },
      ];
    }),
  );
}

const placesFrom = (rows: readonly PlaceRow[]): Map<Id, UsePlace[]> =>
  new Map(
    [...Map.groupBy(rows, ({ conceptId }) => conceptId)].map(([concept, where]) => [
      concept,
      where.map(({ pageId, drawingId }): UsePlace =>
        drawingId === null
          ? { kind: 'link', conceptId: pageId }
          : { kind: 'drawing', conceptId: pageId, drawingId },
      ),
    ]),
  );
