import { FOUND_TYPES, type FoundItem, type FoundPage, type TableName } from '@/contract';
import {
  excerptOf,
  findPassage,
  normalizeText,
  queryWords,
  rateLine,
  type DocBlock,
  type Id,
} from '@/domain';
import { toPage } from '../shared/pages';
import { CURRENT_WORKSPACE } from '../shared/selection';
import { findDrawnLinks, narrow } from './narrowing';
import type { SearchRequest } from './schema';
import { askForState, prepareTexts, type State } from './texts';

type FoundType = FoundItem['type'];

const TABLES = {
  concept: 'concepts',
  question: 'questions',
  topic: 'topics',
  board: 'boards',
} satisfies Record<FoundType, TableName>;
const TYPES = Object.fromEntries(FOUND_TYPES.map((type) => [TABLES[type], type]));

/** How much of a text to show before the first word that was found, and altogether. */
const EXCERPT = { before: 120, length: 360 };

/** Without it, SQLite would put a text together again for each word that it looks for. */
const ONCE = 'LIMIT -1 OFFSET 0';

/** The drawings in the document `d` of the item `i`, or the one that it is itself. */
const DRAWING_IDS = 'coalesce(d.drawing_ids, i.drawing_ids)';

/** Everything that belongs to the item `i`: its own text, that of its document `d`, and what is in the drawings of both. */
const EVERYTHING = `i.text || coalesce(char(10) || d.text, '') || CASE WHEN ${DRAWING_IDS} IS NULL THEN '' ELSE coalesce((
  SELECT char(10) || group_concat(w.text, char(10)) FROM search_texts w
  WHERE w.workspace_id = i.workspace_id AND w.table_name = 'drawings'
    AND w.record_id IN (SELECT value FROM json_each(${DRAWING_IDS}))
), '') END`;

interface Row {
  tableName: string;
  id: string;
  title: string | null;
  description: string;
  archivedAt: string | null;
  /** JSON, as are the texts of the drawings by their ids. */
  blocks: string | null;
  drawn: string | null;
  total: number;
}

export async function search(db: D1Database, request: SearchRequest): Promise<FoundPage> {
  const drawnLinks = await findDrawnLinks(db, request);
  const question = askFor(db, request, drawnLinks);
  // Both at once, because nearly always nothing has changed since the last search, and each trip to the database takes longer than the search.
  const [states, found] = await db.batch([askForState(db), question]);
  const [state] = states!.results as State[];
  let rows = found!.results as Row[];
  let isComplete = true;
  if (state && !state.isComplete) {
    isComplete = await prepareTexts(db, state);
    if (!isComplete && request.partial === 'no') return toPage([], 0, 0, isComplete);
    rows = (await question.all<Row>()).results;
  }
  // Every row says how many there are, but a page beyond the last one has none.
  if (rows.length === 0 && request.offset > 0) {
    const first = await askFor(db, { ...request, limit: 1, offset: 0 }, drawnLinks).first<Row>();
    return toPage([], first?.total ?? 0, request.offset, isComplete);
  }
  const words = queryWords(request.query);
  // Without a title, it was deleted in this very moment.
  const items = rows.flatMap(({ title, ...row }) =>
    title === null ? [] : [toResult({ ...row, title }, words)],
  );
  return toPage(items, rows[0]?.total ?? 0, request.offset, isComplete);
}

/**
 * Titles that match come first, because they say more than a word somewhere in a text. The database looks through
 * everything, and only what is on this page comes out of it.
 */
function askFor(
  db: D1Database,
  request: SearchRequest,
  drawnLinks: readonly Id[],
): D1PreparedStatement {
  const words = queryWords(request.query);
  const values: (string | number)[] = [...words, words.join(' '), request.limit, request.offset];
  const phrase = `?${words.length + 1}`;
  const all = (test: (word: string) => string) =>
    words.map((_, index) => test(`?${index + 1}`)).join(' AND ');
  const inTitle = all((word) => `instr(title, ${word}) > 0`);
  const chosen = narrow('i.record_id', request, drawnLinks, (value) => `?${values.push(value)}`);
  const tables = (request.types ?? FOUND_TYPES).map((type) => `'${TABLES[type]}'`).join(', ');
  return db
    .prepare(
      `WITH items AS (
         SELECT i.table_name, i.record_id, i.title, i.document_id, ${DRAWING_IDS} AS drawing_ids, ${EVERYTHING} AS everything
         FROM search_texts i LEFT JOIN search_texts d ON d.workspace_id = i.workspace_id
           AND d.table_name = 'documents' AND d.record_id = i.document_id
         WHERE i.workspace_id = ${CURRENT_WORKSPACE} AND i.table_name IN (${tables}) AND ${stateOf(request)}${chosen}
         ${ONCE}
       ),
       matching AS (
         SELECT table_name, record_id, title, document_id, drawing_ids,
           CASE WHEN title = ${phrase} THEN 0 WHEN instr(title, ${phrase}) = 1 THEN 1
             WHEN instr(title, ${phrase}) > 0 THEN 2 WHEN ${inTitle} THEN 3
             WHEN instr(everything, ' ' || ${phrase}) > 0 THEN 4
             WHEN ${all((word) => `instr(everything, ' ' || ${word}) > 0`)} THEN 5 ELSE 6 END AS rank,
           length(everything) - length(replace(everything, ' ' || ${phrase}, '')) AS mentions
         FROM items WHERE ${all((word) => `instr(everything, ${word}) > 0`)}
           ${{ yes: '', no: `AND NOT (${inTitle})`, only: `AND ${inTitle}` }[request.titles]} ${ONCE}
       ),
       page AS (
         SELECT *, CASE rank WHEN 4 THEN -mentions ELSE 0 END AS rarity, count(*) OVER () AS total
         FROM matching ORDER BY rank, rarity, title, record_id
         LIMIT ?${words.length + 2} OFFSET ?${words.length + 3}
       )
       SELECT p.table_name AS tableName, p.record_id AS id, p.total,
         coalesce(c.title, q.title, t.name, b.name) AS title,
         coalesce(nullif(c.missed, ''), c.description, q.note, t.description, b.description) AS description,
         coalesce(c.archived_at, q.archived_at) AS archivedAt,
         d.blocks, (
           SELECT json_group_object(w.id, json_object('text', w.plain_text, 'format', coalesce(w.content ->> '$.format', ''))) FROM drawings w
           WHERE w.workspace_id = ${CURRENT_WORKSPACE} AND w.id IN (SELECT value FROM json_each(p.drawing_ids))
         ) AS drawn
       FROM page p
       ${Object.entries({ c: 'concepts', q: 'questions', t: 'topics', b: 'boards' })
         .map(
           ([name, table]) => `LEFT JOIN ${table} ${name} ON p.table_name = '${table}'
             AND ${name}.workspace_id = ${CURRENT_WORKSPACE} AND ${name}.id = p.record_id`,
         )
         .join('\n')}
       LEFT JOIN documents d ON d.workspace_id = ${CURRENT_WORKSPACE} AND d.id = p.document_id
       ORDER BY p.rank, p.rarity, p.title, p.record_id`,
    )
    .bind(...values);
}

/** Topics and boards cannot be archived. */
function stateOf({ archived }: SearchRequest): string {
  if (archived === 'any') return 'true';
  return archived === 'yes' ? 'i.is_archived = 1' : 'i.is_archived = 0';
}

/** What a title says already does not need a passage, so the other words decide which one is shown. */
function toResult(row: Row & { title: string }, words: readonly string[]): FoundItem {
  const { tableName, id, title, description, archivedAt } = row;
  const foldedTitle = normalizeText(title);
  const missing = words.filter((word) => !foldedTitle.includes(word));
  const wanted = missing.length > 0 ? missing : words;
  const drawings = JSON.parse(row.drawn ?? '{}') as Record<string, { text: string; format: string }>;
  const drawn = Object.fromEntries(
    Object.entries(drawings).map(([drawingId, { text }]) => [drawingId, text]),
  );
  // A board that is a drawing has no text around it.
  const blocks = row.blocks
    ? (JSON.parse(row.blocks) as DocBlock[])
    : Object.keys(drawn).map((drawingId) => ({
        id: '',
        type: 'drawing',
        props: { drawingId },
        children: [],
      }));
  const passage = findPassage(blocks, wanted, drawn) ?? findPassage(blocks, words, drawn);
  const isDescribed =
    rateLine(description, wanted) > (passage ? rateLine(passage.text, wanted) : 0);
  const format = drawings[passage?.drawingId ?? '']?.format;
  return {
    type: TYPES[tableName]!,
    id,
    title,
    description,
    archivedAt,
    foundIn:
      missing.length === 0
        ? 'title'
        : isDescribed || !passage
          ? 'description'
          : passage.isDrawn
            ? 'drawing'
            : 'text',
    excerpt: passage && excerptOf(passage.text.trim(), words, EXCERPT),
    blockId: passage?.blockId || null,
    noteOn: passage?.noteOn ?? null,
    drawing:
      passage?.drawingId && format !== undefined ? { id: passage.drawingId, format } : null,
  };
}
