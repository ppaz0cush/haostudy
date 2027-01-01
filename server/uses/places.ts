import type { PlaceToLookAt } from '@/contract';
import { ASKS_ABOUT_ID, type Id } from '@/domain';
import { CURRENT_WORKSPACE, type Condition } from '../shared/selection';
import { conceptAt, noteLeadsTo } from './links';

/*
 * Questions about `uses`, in the workspace of the request. All of it is only right behind `bringUpToDate` (`table.ts`), in the same batch.
 */

/** The texts that are the page of something that exists. */
const PAGES = `SELECT c.id AS page_id, u.concept_ids, u.drawing_ids
  FROM concepts c CROSS JOIN uses u ON u.workspace_id = c.workspace_id AND u.table_name = 'documents' AND u.record_id = c.document_id
  WHERE c.workspace_id = ${CURRENT_WORKSPACE}`;

/**
 * Where concepts appear in texts and drawings, as `findPlaces` in the domain says it: `concept_id`, the concept on whose page that is (`page_id`), and `drawing_id`, which is null for
 * a link in the text. A concept that is in a drawing several times has one row for it, and none for its own page.
 */
export const PLACES = `
  SELECT used.value AS concept_id, p.page_id, NULL AS drawing_id
  FROM (${PAGES}) p CROSS JOIN json_each(p.concept_ids) used WHERE used.value <> p.page_id
  UNION ALL
  SELECT used.value, p.page_id, d.record_id
  FROM (${PAGES}) p CROSS JOIN json_each(p.drawing_ids) shown
  CROSS JOIN uses d ON d.workspace_id = ${CURRENT_WORKSPACE} AND d.table_name = 'drawings' AND d.record_id = shown.value
  CROSS JOIN json_each(d.concept_ids) used WHERE used.value <> p.page_id`;

/** “Used in”: `concept_id` and `number`, the places above and the lines, without what `withoutAsked` in the domain leaves out. A concept that is used nowhere has no row. */
export const USE_COUNTS = `SELECT concept_id, count(*) AS number FROM (
    SELECT concept_id FROM (${PLACES}) p WHERE p.drawing_id IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM relationships r WHERE r.workspace_id = ${CURRENT_WORKSPACE} AND r.source_id = p.concept_id AND r.target_id = p.page_id AND r.type_id = '${ASKS_ABOUT_ID}')
    UNION ALL SELECT source_id FROM relationships WHERE workspace_id = ${CURRENT_WORKSPACE}
    UNION ALL SELECT target_id FROM relationships WHERE workspace_id = ${CURRENT_WORKSPACE}
  ) GROUP BY concept_id`;

/** Whether the concept `t` is used in more places than this. “Less than 3” is “not more than 2”. */
export const isUsedMoreThan = (number: number): Condition => ({
  sql: `t.id IN (SELECT concept_id FROM (${USE_COUNTS}) WHERE number > ?)`,
  values: [number],
});

/** Whether the concept `t` has a drawing on its page, of any kind or of this one, such as `GRAPH_FORMAT`. */
export const hasDrawing = (format?: string): Condition => ({
  sql: `EXISTS (SELECT 1 FROM uses u CROSS JOIN json_each(u.drawing_ids) shown
    CROSS JOIN uses d ON d.workspace_id = u.workspace_id AND d.table_name = 'drawings' AND d.record_id = shown.value
    WHERE u.workspace_id = t.workspace_id AND u.table_name = 'documents' AND u.record_id = t.document_id
    ${format === undefined ? '' : 'AND d.format = ?'})`,
  values: format === undefined ? [] : [format],
});

const WANTED = `r.value ->> 'conceptId'`;
/** A block is at `$[2].children[0]`, and what is in it below `.content` or `.props` of that. */
const ITS_BLOCK = `substr(h.fullkey, 1, instr(replace(h.fullkey, '.props', '.content'), '.content') - 1)`;

const IN_TEXTS = `
  SELECT r.key AS position, (
    SELECT d.blocks ->> (${ITS_BLOCK} || '.id') FROM json_tree(d.blocks) h
    WHERE CASE h.key WHEN 'href' THEN ${conceptAt('h.atom')} = ${WANTED} WHEN 'note' THEN ${noteLeadsTo('h.atom', WANTED)} END
    ORDER BY h.id LIMIT 1
  ) AS part
  FROM json_each(?1) r CROSS JOIN documents d ON d.workspace_id = ${CURRENT_WORKSPACE} AND d.id = r.value ->> 'id'`;

/** What is on a drawing is in lists of its scene, whichever kind it is. */
const IN_DRAWINGS = `
  SELECT r.key AS position, (
    SELECT s.value ->> 'id' FROM json_each(d.content, '$.scene') list CROSS JOIN json_each(d.content, list.fullkey) s
    WHERE CASE s.type WHEN 'object' THEN ${conceptAt(`s.value ->> 'link'`)} = ${WANTED}
      OR ${noteLeadsTo(`coalesce(s.value ->> 'note', s.value ->> '$.customData.note', '')`, WANTED)} END
    ORDER BY list.id, s.id LIMIT 1
  ) AS part
  FROM json_each(?1) r CROSS JOIN drawings d ON d.workspace_id = ${CURRENT_WORKSPACE} AND d.id = r.value ->> 'id'`;

/**
 * The first block or node that leads to the concept, for each of these. Null when nothing does (any more), and for a drawing also when only another version of it does, between which
 * nobody has chosen yet.
 */
export async function findParts(
  db: D1Database,
  places: readonly PlaceToLookAt[],
): Promise<(Id | null)[]> {
  const results = await db.batch<{ position: number; part: Id | null }>(
    [IN_TEXTS, IN_DRAWINGS].map((sql) => db.prepare(sql).bind(JSON.stringify(places))),
  );
  const found = new Map(
    results.flatMap(({ results: rows }) => rows.map(({ position, part }) => [position, part])),
  );
  return places.map((_, index) => found.get(index) ?? null);
}

/** What a page can have without saying anything. */
const SAYS_NOTHING = ['paragraph', 'drawing', 'text', 'link'];

/** Which of these texts have something besides drawings: words, a picture, a table. It stops at the first. */
export async function findWritten(db: D1Database, documentIds: readonly Id[]): Promise<Id[]> {
  const { results } = await db
    .prepare(
      `SELECT d.id FROM json_each(?1) r CROSS JOIN documents d ON d.workspace_id = ${CURRENT_WORKSPACE} AND d.id = r.value
       WHERE EXISTS (SELECT 1 FROM json_tree(d.blocks) t
         WHERE (t.key = 'text' AND trim(t.atom, ' ' || char(9, 10, 160)) <> '')
           OR (t.key = 'type' AND t.atom NOT IN (${SAYS_NOTHING.map((type) => `'${type}'`).join(', ')})))`,
    )
    .bind(JSON.stringify(documentIds))
    .all<{ id: Id }>();
  return results.map(({ id }) => id);
}

/** Which of these texts show a drawing that exists, also one that leads to no concept. All of it is only right behind `bringUpToDate`. */
export async function findDrawn(db: D1Database, documentIds: readonly Id[]): Promise<Id[]> {
  const { results } = await db
    .prepare(
      `SELECT u.record_id AS id FROM json_each(?1) r
       CROSS JOIN uses u ON u.workspace_id = ${CURRENT_WORKSPACE} AND u.table_name = 'documents' AND u.record_id = r.value
       WHERE EXISTS (SELECT 1 FROM json_each(u.drawing_ids) shown
         CROSS JOIN uses d ON d.workspace_id = u.workspace_id AND d.table_name = 'drawings' AND d.record_id = shown.value)`,
    )
    .bind(JSON.stringify(documentIds))
    .all<{ id: Id }>();
  return results.map(({ id }) => id);
}
