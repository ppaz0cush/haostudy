import type { TableName } from '@/contract';
import { normalizeText, onOneLine } from '@/domain';
import { toJsonLists } from '../records/write';
import { foldForSearch, withSingleSpaces } from './fold';

const DRAWING = `'"drawingId":"'`;
const afterDrawing = (blocks: string) =>
  `substr(${blocks}, instr(${blocks}, ${DRAWING}) + length(${DRAWING}))`;

/**
 * The drawings that the document `d` shows, as JSON. Their ids are cut out of its blocks one after the other, because taking
 * the blocks of all documents apart needs far more time.
 */
export const DRAWING_IDS = `CASE WHEN instr(d.blocks, ${DRAWING}) > 0 THEN (
  WITH RECURSIVE following(blocks) AS (
    SELECT ${afterDrawing('d.blocks')}
    UNION ALL SELECT ${afterDrawing('blocks')} FROM following WHERE instr(blocks, ${DRAWING}) > 0
  )
  SELECT json_group_array(substr(blocks, 1, instr(blocks, '"') - 1)) FROM following
) END`;

/** What the board `b` is, if it is a drawing. */
const DRAWN = `(SELECT json_group_array(l.drawing_id) FROM board_drawings l
  WHERE l.workspace_id = ?1 AND l.board_id = b.id HAVING count(*) > 0)`;

/** What is searched, and what the text of it is. Only the old workspaces have descriptions, and only Tech has what was missed. */
const SOURCES = {
  c: {
    table: 'concepts',
    text: `iif(c.missed = '', c.description, trim(c.description || char(10) || c.missed, char(10)))`,
  },
  q: { table: 'questions', text: 'q.note' },
  t: { table: 'topics', text: 't.description' },
  b: { table: 'boards', text: 'b.description' },
  d: { table: 'documents', text: 'd.plain_text' },
  w: { table: 'drawings', text: 'w.plain_text' },
} satisfies Record<string, { table: TableName; text: string }>;
const EACH = Object.entries(SOURCES);
export const TABLES: TableName[] = EACH.map(([, { table }]) => table);

/** The record that a row `r` with "table" and id names. */
const JOINS = EACH.map(
  ([name, { table }]) =>
    `LEFT JOIN ${table} ${name} ON r."table" = '${table}' AND ${name}.workspace_id = ?1 AND ${name}.id = r.id`,
).join('\n');

const TEXT = `coalesce(${EACH.map(([, { text }]) => text).join(', ')})`;
/** In bytes, which the database knows without reading the text. */
const SIZE = `coalesce(${EACH.map(([, { text }]) => `octet_length(${text})`).join(', ')}, 0)`;

/** What else a concept has in words, which filters look through (`shared/table-filter.ts`). */
const SIZE_OF_FIELDS = 'coalesce(octet_length(c.missed) + octet_length(c.field_values), 0)';

/**
 * How much one request prepares: 1 to 2 ms here, and four times that on the website, where a request has 10 ms for everything.
 * The number of texts counts as well, because many short ones take as long as a long one.
 */
const PORTION = { size: 40_000, texts: 150 };

/**
 * Texts that are not prepared yet are noted next to those that are, under a name that no search looks for. So whatever one
 * request has done stays done, and the next one goes on. A note has many of them, because Cloudflare counts every row that is
 * written.
 */
export const WAITING = `workspace_id = ?1 AND table_name = 'waiting'`;

/** The `text` of a note. */
interface Waiting {
  /** Table and id of each record. */
  records: [table: string, id: string][];
  /** How much of the first one is prepared already, in letters as the database counts them. */
  start: number;
}

/**
 * Notes what a query returns as `name` of the table and `id`. The later a note is made, the later it comes, because a text that
 * has changed again has to be prepared once more after that.
 */
export const note = (query: string) => `INSERT INTO search_texts
    (workspace_id, table_name, record_id, title, is_archived, text)
  SELECT ?1, 'waiting', printf('%012d %06d', (SELECT revision FROM workspaces WHERE id = ?1), part), '', 0,
    json_object('records', json_group_array(json_array(name, id)), 'start', 0)
  FROM (SELECT name, id, (row_number() OVER (ORDER BY name, id) - 1) / ${PORTION.texts} AS part FROM (${query}))
  GROUP BY part`;

const FIRST_NOTE = `SELECT record_id AS id, text FROM search_texts WHERE ${WAITING} ORDER BY record_id LIMIT 1`;

interface Note {
  id: string;
  text: string;
}

/** The first records of the first note, as many as fit into a portion. A text that is longer than that comes alone. */
const ITS_RECORDS = `WITH listed AS (
    SELECT r.key AS position, r.value ->> 0 AS "table", r.value ->> 1 AS id, iif(r.key = 0, n.text ->> 'start', 0) AS start
    FROM (${FIRST_NOTE}) n CROSS JOIN json_each(n.text, '$.records') r
  ), measured AS (
    SELECT r.*, sum(max(${SIZE} - start, 0) + ${SIZE_OF_FIELDS}) OVER (ORDER BY position) AS total FROM listed r ${JOINS}
  )
  SELECT "table", r.id, start, iif(start = 0, coalesce(c.title, q.title, t.name, b.name, ''), '') AS title,
    coalesce(c.archived_at, q.archived_at) IS NOT NULL AS isArchived,
    coalesce(c.document_id, q.answer_document_id) AS documentId, coalesce(${DRAWING_IDS}, ${DRAWN}) AS drawingIds,
    iif(start = 0, c.missed, NULL) AS missed, iif(start = 0, c.field_values, NULL) AS fieldValues,
    substr(${TEXT}, start + 1, ${PORTION.size}) AS text, length(${TEXT}) - start > ${PORTION.size} AS isCut
  FROM measured r ${JOINS} WHERE total <= ${PORTION.size} OR position = 0 ORDER BY position`;

interface Source {
  table: string;
  id: string;
  start: number;
  title: string;
  isArchived: number;
  documentId: string | null;
  drawingIds: string | null;
  /** Only of a concept, when it is begun. */
  missed: string | null;
  fieldValues: string | null;
  /** From the start, and not more than one portion. Null if the record was deleted since. */
  text: string | null;
  isCut: number | null;
}

export const FIRST_PORTION = [FIRST_NOTE, ITS_RECORDS];

/** Another search can have done the same in the meantime. Then the note is gone, or shorter, and nothing happens. */
const THIS_NOTE = `${WAITING} AND record_id = ?2 AND text = ?3`;
const IS_THERE = `EXISTS (SELECT 1 FROM search_texts WHERE ${THIS_NOTE})`;

const REMOVE = `DELETE FROM search_texts WHERE workspace_id = ?1
  AND (table_name, record_id) IN (SELECT value ->> 0, value ->> 1 FROM json_each(?4)) AND ${IS_THERE}`;

const PUT = `INSERT INTO search_texts
    (workspace_id, table_name, record_id, title, is_archived, document_id, drawing_ids, fields, text)
  SELECT ?1, value ->> 'table', value ->> 'id', value ->> 'title', value ->> 'isArchived', value ->> 'documentId',
    value ->> 'drawingIds', value ->> 'fields', value ->> 'text'
  FROM json_each(?4) WHERE ${IS_THERE}
  ON CONFLICT DO UPDATE SET text = text || char(10) || excluded.text`;

const SHORTEN_NOTE = `UPDATE search_texts SET text = ?4 WHERE ${THIS_NOTE}`;
const REMOVE_NOTE = `DELETE FROM search_texts WHERE ${THIS_NOTE}`;

/** Ends with a line if there is one, otherwise with a word, so that a search finds what is on both sides. */
function firstPart(text: string): string {
  const end = text.lastIndexOf('\n') + 1 || text.lastIndexOf(' ') + 1 || text.length;
  return text.slice(0, end);
}

/** The database counts an emoji as one letter, and JavaScript as two. */
const countLetters = (text: string) => text.length - (text.match(/[\ud800-\udbff]/g)?.length ?? 0);

/**
 * The texts in the fields of a concept, each on its own. Also those of fields that are deleted: when one comes back, its concepts have not changed, and nobody would prepare them again.
 */
function foldFields({ missed, fieldValues }: Source): string | null {
  const texts = Object.entries({
    ...(missed && { missed }),
    ...(JSON.parse(fieldValues ?? '{}') as object),
  }).filter((entry): entry is [string, string] => typeof entry[1] === 'string');
  if (texts.length === 0) return null;
  return JSON.stringify(
    Object.fromEntries(texts.map(([name, text]) => [name, normalizeText(text)])),
  );
}

const toRow = (source: Source) => {
  const { table, id, title, text, isArchived, documentId, drawingIds } = source;
  return {
    table,
    id,
    title: withSingleSpaces(onOneLine(title)),
    isArchived,
    documentId,
    drawingIds,
    fields: foldFields(source),
    text: foldForSearch(title ? `${onOneLine(title)}\n${text}` : text!),
  };
};

type Run = (sql: string, ...values: unknown[]) => D1PreparedStatement;

/** Prepares what `FIRST_PORTION` has returned, and notes the rest. */
export function preparePortion(run: Run, [notes, found]: D1Result[]): D1PreparedStatement[] {
  const [first] = notes!.results as Note[];
  if (!first) return [];
  const { records } = JSON.parse(first.text) as Waiting;
  const sources = found!.results as Source[];
  const rest: Waiting = { records: records.slice(sources.length), start: 0 };
  const [long] = sources;
  if (long?.text && long.isCut) {
    long.text = firstPart(long.text);
    rest.records.unshift(records[0]!);
    rest.start = long.start + countLetters(long.text);
  }
  const change = (sql: string, ...values: unknown[]) => run(sql, first.id, first.text, ...values);
  const begun = sources.filter(({ start }) => start === 0).map(({ table, id }) => [table, id]);
  const rows = sources.filter(({ text }) => text !== null).map(toRow);
  return [
    change(REMOVE, JSON.stringify(begun)),
    ...toJsonLists(rows).map((list) => change(PUT, list)),
    rest.records.length > 0 ? change(SHORTEN_NOTE, JSON.stringify(rest)) : change(REMOVE_NOTE),
  ];
}
