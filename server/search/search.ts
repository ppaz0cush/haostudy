import { queryWords } from '@/domain';
import { toPage, type Page } from '../shared/pages';
import { hasState } from '../shared/fields';
import { allOf, CURRENT_WORKSPACE } from '../shared/selection';
import { foldText, ONE_BY_ONE } from './folding';
import { FOUND_TYPES, type SearchRequest, type SearchResult } from './schema';

type FoundType = SearchResult['type'];

/** Where the words are looked for besides the texts. */
const SOURCES: Record<FoundType, string> = {
  concept: `SELECT 'concept' AS type, t.id, t.title, t.description, t.archived_at, t.document_id FROM concepts t`,
  question: `SELECT 'question', t.id, t.title, t.note, t.archived_at, t.answer_document_id FROM questions t`,
  topic: `SELECT 'topic', t.id, t.name, t.description, NULL, NULL FROM topics t`,
  board: `SELECT 'board', t.id, t.name, t.description, NULL, NULL FROM boards t`,
};
const canBeArchived = (type: FoundType) => type === 'concept' || type === 'question';

function selectItems({ types = [...FOUND_TYPES], archived }: SearchRequest): string {
  const wanted = types.filter((type) => canBeArchived(type) || archived !== 'yes');
  const parts = wanted.map((type) => {
    const states = canBeArchived(type) ? hasState(archived) : [];
    return `${SOURCES[type]} WHERE t.workspace_id = ${CURRENT_WORKSPACE} AND ${allOf(states).sql}`;
  });
  // The columns get their names from the first part, which has to be there in any case.
  return [`${SOURCES.concept} WHERE false`, ...parts].join(' UNION ALL ');
}

const DRAWING = `'"drawingId":"'`;
const afterDrawing = (blocks: string) =>
  `substr(${blocks}, instr(${blocks}, ${DRAWING}) + length(${DRAWING}))`;

/**
 * The texts in the drawings of the document `d`. Looking for every drawing in every document would read all drawings
 * for each document that has one, so their ids are cut out of its blocks, one after the other.
 */
const DRAWN = `CASE WHEN instr(d.blocks, ${DRAWING}) > 0 THEN (
  WITH RECURSIVE following(blocks) AS (
    SELECT ${afterDrawing('d.blocks')}
    UNION ALL SELECT ${afterDrawing('blocks')} FROM following WHERE instr(blocks, ${DRAWING}) > 0
  )
  SELECT group_concat(w.plain_text, char(10)) FROM drawings w
  WHERE w.workspace_id = d.workspace_id
    AND w.id IN (SELECT substr(blocks, 1, instr(blocks, '"') - 1) FROM following)
) END`;

/** Control characters that nobody types. Lengths would not do, because folding removes some characters. */
const AFTER_TITLE = 'char(28)';
const AFTER_DESCRIPTION = 'char(29)';

/** How much of a text to show before the word that was found, and altogether. */
const BEFORE = 120;
const EXCERPT = 360;

interface Row {
  type: FoundType;
  id: string;
  title: string;
  description: string;
  archivedAt: string | null;
  excerpt: string | null;
  isStart: number;
  isEnd: number;
  total: number;
}

/**
 * Titles that match come first, because they say more than a word somewhere in a text. Everything happens in the
 * database, and only what is on this page comes out of it.
 */
export async function search(db: D1Database, request: SearchRequest): Promise<Page<SearchResult>> {
  const words = queryWords(request.query);
  const phrase = `?${words.length + 1}`;
  const all = (text: string) =>
    words.map((_, index) => `instr(${text}, ?${index + 1}) > 0`).join(' AND ');
  const fields = 'type, id, title, description, archived_at';
  const { parts, result } = foldText('texts', [fields, 'content'], words);
  const { results } = await db
    .prepare(
      `WITH items AS (
         SELECT i.*, coalesce(d.plain_text, '') || char(10) || coalesce(${DRAWN}, '') AS content
         FROM (${selectItems(request)}) i
         LEFT JOIN documents d ON d.workspace_id = ${CURRENT_WORKSPACE} AND d.id = i.document_id
         ${ONE_BY_ONE}
       ),
       texts AS (
         SELECT ${fields}, content,
           title || ${AFTER_TITLE} || description || ${AFTER_DESCRIPTION} || content AS text
         FROM items ${ONE_BY_ONE}
       ),
       ${parts.join(',\n')},
       matching AS (
         SELECT ${fields}, content,
           substr(text, 1, instr(text, ${AFTER_TITLE}) - 1) AS foldedTitle,
           substr(text, instr(text, ${AFTER_DESCRIPTION}) + 1) AS foldedContent
         FROM ${result} WHERE ${all('text')}
       ),
       page AS (
         SELECT *, count(*) OVER () AS total,
           CASE WHEN foldedTitle = ${phrase} THEN 0 WHEN instr(foldedTitle, ${phrase}) = 1 THEN 1
             WHEN instr(foldedTitle, ${phrase}) > 0 THEN 2 WHEN ${all('foldedTitle')} THEN 3 ELSE 4 END AS rank
         FROM matching ORDER BY rank, title COLLATE NOCASE, id
         LIMIT ?${words.length + 2} OFFSET ?${words.length + 3}
       )
       SELECT type, id, title, description, archived_at AS archivedAt, total,
         substr(content, max(hit - ${BEFORE}, 1), ${EXCERPT}) AS excerpt,
         hit <= ${BEFORE + 1} AS isStart,
         max(hit - ${BEFORE}, 1) + ${EXCERPT} > length(content) AS isEnd
       FROM (
         SELECT *, (
           SELECT min(nullif(instr(foldedContent, value), 0)) FROM json_each(?${words.length + 4})
         ) AS hit FROM page ${ONE_BY_ONE}
       ) ORDER BY rank, title COLLATE NOCASE, id`,
    )
    .bind(...words, words.join(' '), request.limit, request.offset, JSON.stringify(words))
    .all<Row>();
  const items = results.map(({ type, id, title, description, archivedAt, ...found }) => ({
    type,
    id,
    title,
    description,
    archivedAt,
    excerpt: excerptOf(found),
  }));
  // Every row says how many there are, but a page beyond the last one has none.
  const isBeyond = results.length === 0 && request.offset > 0;
  const total = isBeyond
    ? (await search(db, { ...request, limit: 1, offset: 0 })).total
    : (results[0]?.total ?? 0);
  return toPage(items, total, request.offset);
}

const excerptOf = ({ excerpt, isStart, isEnd }: Pick<Row, 'excerpt' | 'isStart' | 'isEnd'>) =>
  excerpt === null ? null : `${isStart ? '' : '…'}${excerpt.trim()}${isEnd ? '' : '…'}`;
