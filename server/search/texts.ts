import type { TableName } from '@/contract';
import { normalizeText, onOneLine } from '@/domain';
import { toJsonLists } from '../records/write';

/**
 * Raise it when the texts are made or folded in another way, also when `normalizeText` changes: all of them are made again
 * then. A test notices the second case.
 */
const FORM = 2;

const DRAWING = `'"drawingId":"'`;
const afterDrawing = (blocks: string) =>
  `substr(${blocks}, instr(${blocks}, ${DRAWING}) + length(${DRAWING}))`;

/**
 * The drawings that the document `t` shows, as JSON. Their ids are cut out of its blocks one after the other, because taking
 * the blocks of all documents apart needs far more time.
 */
const DRAWING_IDS = `CASE WHEN instr(t.blocks, ${DRAWING}) > 0 THEN (
  WITH RECURSIVE following(blocks) AS (
    SELECT ${afterDrawing('t.blocks')}
    UNION ALL SELECT ${afterDrawing('blocks')} FROM following WHERE instr(blocks, ${DRAWING}) > 0
  )
  SELECT json_group_array(substr(blocks, 1, instr(blocks, '"') - 1)) FROM following
) END`;

const ITEM = `NULL AS drawingIds, t.id`;
const CONTENT = `'' AS title, 0 AS isArchived, NULL AS documentId, t.plain_text AS text, t.id`;

/** What the texts are made of. */
const SOURCES = {
  concepts: `SELECT t.title, t.archived_at IS NOT NULL AS isArchived, t.document_id AS documentId,
    t.description AS text, ${ITEM} FROM concepts t`,
  questions: `SELECT t.title, t.archived_at IS NOT NULL AS isArchived, t.answer_document_id AS documentId,
    t.note AS text, ${ITEM} FROM questions t`,
  topics: `SELECT t.name AS title, 0 AS isArchived, NULL AS documentId, t.description AS text, ${ITEM} FROM topics t`,
  boards: `SELECT t.name AS title, 0 AS isArchived, NULL AS documentId, t.description AS text, ${ITEM} FROM boards t`,
  documents: `SELECT ${CONTENT}, ${DRAWING_IDS} AS drawingIds FROM documents t`,
  drawings: `SELECT ${CONTENT}, NULL AS drawingIds FROM drawings t`,
} satisfies Partial<Record<TableName, string>>;

interface Source {
  id: string;
  title: string;
  isArchived: number;
  documentId: string | null;
  text: string;
  drawingIds: string | null;
}

/** Leaves alone the spaces that are single already: they are nearly all, and replacing them takes most of the time. */
const withSingleSpaces = (text: string) =>
  normalizeText(text)
    .replace(/[^\S\n ]+/g, ' ')
    .replace(/ {2,}/g, ' ');

/**
 * Every word that begins somewhere has a space in front of it, so that the database can tell the beginning of a word from
 * its middle. Those that follow a sign, such as "limit" in "rate-limit", are therefore added once more at the end.
 */
export function foldForSearch(text: string): string {
  const folded = ` ${withSingleSpaces(text).replace(/\n ?/g, '\n ')}`;
  const afterSigns = new Set(folded.match(/(?<=[^\p{L}\p{N}\s])[\p{L}\p{N}]+/gu));
  return [folded, ...[...afterSigns].map((word) => ` ${word}`)].join('\n');
}

const toRow = (table: TableName, { id, title, text, ...rest }: Source) => ({
  ...rest,
  table,
  id,
  title: withSingleSpaces(onOneLine(title)),
  text: foldForSearch(title ? `${onOneLine(title)}\n${text}` : text),
});

const PUT = `INSERT OR REPLACE INTO search_texts
    (workspace_id, table_name, record_id, title, is_archived, document_id, drawing_ids, text)
  SELECT ?1, value ->> 'table', value ->> 'id', value ->> 'title', value ->> 'isArchived', value ->> 'documentId',
    value ->> 'drawingIds', value ->> 'text'
  FROM json_each(?2)`;

interface State {
  id: string;
  isUpToDate: number;
  /** The batch up to which everything is prepared. Null when it is not part of the history that the log knows. */
  since: number | null;
}

const STATE = `SELECT w.id, p.form = ?1 AND p.revision = w.revision AND p.head = w.head AS isUpToDate,
    CASE WHEN p.form = ?1 AND (
      (p.revision = w.log_revision AND p.head = w.log_head)
      OR (p.revision > w.log_revision AND EXISTS (
        SELECT 1 FROM changes c WHERE c.workspace_id = w.id AND c.revision = p.revision AND c.batch_id = p.head
      ))
    ) THEN p.revision END AS since
  FROM workspaces w LEFT JOIN search_progress p ON p.workspace_id = w.id
  WHERE w.status = 'current'`;

const CHANGED = 'FROM changes WHERE workspace_id = ?1 AND revision > ?2';

/**
 * Prepares the texts that have changed since the last search. It asks the log of changes, as every browser does
 * (`workspaces/delta.ts`), so nobody who writes records has to think of the search.
 *
 * Several searches at once can do the same work twice, but not spoil it: texts are read in one moment and stored together
 * with the batch that was the latest one in that moment. Whatever was changed later is therefore prepared again.
 */
export async function prepareTexts(db: D1Database): Promise<void> {
  const { results: states } = await db.prepare(STATE).bind(FORM).all<State>();
  const [state] = states;
  if (!state || state.isUpToDate) return;
  const { id, since } = state;

  const tables = Object.keys(SOURCES) as (keyof typeof SOURCES)[];
  const [latest, ...sources] = await db.batch([
    db.prepare('SELECT revision, head FROM workspaces WHERE id = ?1').bind(id),
    ...tables.map((table) => {
      const all = `${SOURCES[table]} WHERE t.workspace_id = ?1`;
      return since === null
        ? db.prepare(all).bind(id)
        : db
            .prepare(`${all} AND t.id IN (SELECT record_id ${CHANGED} AND table_name = ?3)`)
            .bind(id, since, table);
    }),
  ]);
  const [position] = latest!.results as { revision: number; head: string }[];
  if (!position) return;
  const rows = tables.flatMap((table, index) =>
    (sources[index]!.results as unknown as Source[]).map((source) => toRow(table, source)),
  );
  await db.batch([
    ...(since === null
      ? [db.prepare('DELETE FROM search_texts'), db.prepare('DELETE FROM search_progress')]
      : [
          db
            .prepare(
              `DELETE FROM search_texts
               WHERE workspace_id = ?1 AND (table_name, record_id) IN (SELECT table_name, record_id ${CHANGED})`,
            )
            .bind(id, since),
        ]),
    ...toJsonLists(rows).map((list) => db.prepare(PUT).bind(id, list)),
    db
      .prepare(
        'INSERT OR REPLACE INTO search_progress (workspace_id, revision, head, form) VALUES (?1, ?2, ?3, ?4)',
      )
      .bind(id, position.revision, position.head, FORM),
  ]);
}
