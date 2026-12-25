import { queryWords } from '@/domain';
import type { Page } from '../shared/pages';
import { hasState } from '../shared/fields';
import { allOf, CURRENT_WORKSPACE } from '../shared/selection';
import { foldText } from './folding';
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
  // One list, because D1 allows only five parts with UNION.
  const firstHit = `SELECT instr(content, value) AS position FROM json_each(?${words.length + 4})`;
  const { parts, result } = foldText('items', ['type', 'id'], words);
  const { results } = await db
    .prepare(
      `WITH drawn AS MATERIALIZED (
         SELECT d.id, group_concat(w.plain_text, char(10)) AS text FROM documents d
         JOIN drawings w ON w.workspace_id = d.workspace_id AND instr(d.blocks, '"' || w.id || '"') > 0
         WHERE d.workspace_id = ${CURRENT_WORKSPACE} AND instr(d.blocks, '"drawingId"') > 0
         GROUP BY d.id
       ),
       items AS MATERIALIZED (
         SELECT i.type, i.id, i.title, i.description, i.archived_at,
           coalesce(d.plain_text, '') || char(10) || coalesce(drawn.text, '') AS content,
           i.title || ${AFTER_TITLE} || i.description || ${AFTER_DESCRIPTION}
             || coalesce(d.plain_text, '') || char(10) || coalesce(drawn.text, '') AS text
         FROM (${selectItems(request)}) i
         LEFT JOIN documents d ON d.workspace_id = ${CURRENT_WORKSPACE} AND d.id = i.document_id
         LEFT JOIN drawn ON drawn.id = d.id
       ),
       ${parts.join(',\n')},
       matching AS MATERIALIZED (
         SELECT i.type, i.id, i.title, i.description, i.archived_at, i.content AS original,
           substr(f.text, 1, instr(f.text, ${AFTER_TITLE}) - 1) AS foldedTitle,
           substr(f.text, instr(f.text, ${AFTER_DESCRIPTION}) + 1) AS content
         FROM ${result} f JOIN items i ON i.type = f.type AND i.id = f.id
         WHERE ${all('f.text')}
       ),
       page AS MATERIALIZED (
         SELECT *, count(*) OVER () AS total,
           (SELECT min(position) FROM (${firstHit}) WHERE position > 0) AS hit,
           CASE WHEN foldedTitle = ${phrase} THEN 0 WHEN instr(foldedTitle, ${phrase}) = 1 THEN 1
             WHEN instr(foldedTitle, ${phrase}) > 0 THEN 2 WHEN ${all('foldedTitle')} THEN 3 ELSE 4 END AS rank
         FROM matching ORDER BY rank, title COLLATE NOCASE, id
         LIMIT ?${words.length + 2} OFFSET ?${words.length + 3}
       )
       SELECT type, id, title, description, archived_at AS archivedAt, total,
         substr(original, max(hit - ${BEFORE}, 1), ${EXCERPT}) AS excerpt,
         hit <= ${BEFORE + 1} AS isStart,
         max(hit - ${BEFORE}, 1) + ${EXCERPT} > length(original) AS isEnd
       FROM page ORDER BY rank, title COLLATE NOCASE, id`,
    )
    .bind(...words, words.join(' '), request.limit, request.offset, JSON.stringify(words))
    .all<Row>();
  const total = results[0]?.total ?? 0;
  const end = request.offset + results.length;
  return {
    items: results.map(({ type, id, title, description, archivedAt, ...found }) => ({
      type,
      id,
      title,
      description,
      archivedAt,
      excerpt: excerptOf(found),
    })),
    total,
    next: end < total ? end : null,
  };
}

const excerptOf = ({ excerpt, isStart, isEnd }: Pick<Row, 'excerpt' | 'isStart' | 'isEnd'>) =>
  excerpt === null ? null : `${isStart ? '' : '…'}${excerpt.trim()}${isEnd ? '' : '…'}`;
