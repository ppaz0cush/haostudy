import type { Mention, MentionPage } from '@/contract';
import {
  conceptLinksIn,
  DRAWING_BLOCK,
  isNewSpace,
  linksIn,
  linksInDrawing,
  MINDMAP_FORMAT,
  type DocBlock,
  type Id,
} from '@/domain';
import { prepareConceptOrQuestion, requireConceptOrQuestion } from '../shared/concept-or-question';
import { toPage } from '../shared/pages';
import { CURRENT_WORKSPACE } from '../shared/selection';
import { PLACES } from '../uses/places';
import { bringUpToDate } from '../uses/table';
import { spaceIn } from '../workspaces/spaces';
import type { MentionRequest } from './schema';

interface Row extends Omit<Mention, 'blockIds'> {
  blocks: string;
  /** What has the address, if it is not the text itself: a mindmap in it, or in Tech and Life any drawing. */
  drawingId: Id | null;
}

/** Records with a text that contains the address `?2` somewhere, except the one that it belongs to. */
const withAddress = (type: Mention['type'], table: string, textId: string) =>
  `SELECT '${type}' AS type, t.id, t.title, t.archived_at AS archivedAt, d.blocks, NULL AS drawingId
   FROM ${table} t CROSS JOIN documents d ON d.workspace_id = t.workspace_id AND d.id = t.${textId}
   WHERE t.workspace_id = ${CURRENT_WORKSPACE} AND t.id <> ?1 AND instr(d.blocks, ?2) > 0`;

/**
 * Those with a mindmap that has the address. A drawing begins with its format, so nobody has to take a large one apart to know that it is none, and texts are only
 * read when there is such a mindmap.
 */
const withMindmap = (type: Mention['type'], table: string, textId: string) =>
  `SELECT '${type}', t.id, t.title, t.archived_at, d.blocks, m.id
   FROM drawings m CROSS JOIN documents d ON d.workspace_id = m.workspace_id AND instr(d.blocks, '"' || m.id || '"') > 0
   CROSS JOIN ${table} t ON t.workspace_id = m.workspace_id AND t.${textId} = d.id
   WHERE m.workspace_id = ${CURRENT_WORKSPACE} AND t.id <> ?1
     AND instr(substr(m.content, 1, 40), '"${MINDMAP_FORMAT}"') > 0 AND instr(m.content, ?2) > 0`;

/** The same of the boards that are drawings. */
const BOARDS = `SELECT 'board' AS type, b.id, b.name AS title, NULL AS archivedAt, d.content AS blocks, NULL AS drawingId
   FROM board_drawings l CROSS JOIN boards b ON b.workspace_id = l.workspace_id AND b.id = l.board_id
   CROSS JOIN drawings d ON d.workspace_id = l.workspace_id AND d.id = l.drawing_id
   WHERE l.workspace_id = ${CURRENT_WORKSPACE} AND instr(d.content, ?2) > 0`;

/** In Tech and Life, everything that links to something is the page of a concept, by its text or by any drawing on it. */
const IN_NEW = `SELECT 'concept' AS type, c.id, c.title, c.archived_at AS archivedAt, d.blocks, p.drawing_id AS drawingId
   FROM (${PLACES}) p CROSS JOIN concepts c ON c.workspace_id = ${CURRENT_WORKSPACE} AND c.id = p.page_id
   CROSS JOIN documents d ON d.workspace_id = c.workspace_id AND d.id = c.document_id
   WHERE p.concept_id = ?1 ORDER BY title COLLATE NOCASE, c.id`;

/**
 * Reads all texts, which takes a few milliseconds. The database only finds the address, which can also be the beginning of a
 * longer one or something that a text says. Whether it is a link is decided here, for the few that have it.
 */
export async function findMentions(
  db: D1Database,
  { of, limit, offset }: MentionRequest,
): Promise<MentionPage> {
  const isNew = isNewSpace(spaceIn(db));
  const results = await db.batch([
    prepareConceptOrQuestion(db, of),
    ...(isNew ? bringUpToDate(db) : []),
    isNew
      ? db.prepare(IN_NEW).bind(of)
      : db
          .prepare(
            `SELECT * FROM (
           ${withAddress('question', 'questions', 'answer_document_id')}
           UNION ALL
           ${withAddress('concept', 'concepts', 'document_id')}
           UNION ALL
           ${withMindmap('question', 'questions', 'answer_document_id')}
           UNION ALL
           ${withMindmap('concept', 'concepts', 'document_id')}
           UNION ALL
           ${BOARDS}
         ) ORDER BY type DESC, title COLLATE NOCASE, id`,
          )
          .bind(of, `s/${of}`),
  ]);
  requireConceptOrQuestion(results[0], of);
  const mentions = new Map<Id, Mention>();
  for (const { blocks: stored, drawingId, ...item } of (results.at(-1)?.results ??
    []) as unknown as Row[]) {
    if (item.type === 'board') {
      if (linksInDrawing(stored).some(({ id }) => id === of)) {
        mentions.set(item.id, { ...item, blockIds: [] });
      }
      continue;
    }
    const blocks = JSON.parse(stored) as DocBlock[];
    const linking = drawingId
      ? blocksWith(blocks, drawingId)
      : blocksLeadingTo(blocks, of, isNew);
    if (linking.length === 0) continue;
    // Its text can have several drawings with the link, and the link itself.
    const all = new Set([...(mentions.get(item.id)?.blockIds ?? []), ...linking]);
    mentions.set(item.id, { ...item, blockIds: idsOf(blocks).filter((id) => all.has(id)) });
  }
  return toPage([...mentions.values()].slice(offset, offset + limit), mentions.size, offset);
}

const blocksLeadingTo = (blocks: readonly DocBlock[], of: Id, isNew: boolean): Id[] =>
  isNew
    ? conceptLinksIn(blocks).flatMap(({ conceptId, blockId }) => (conceptId === of ? [blockId] : []))
    : linksIn(blocks).flatMap(({ id, blockId }) => (id === of ? [blockId] : []));

const idsOf = (blocks: readonly DocBlock[]): Id[] =>
  blocks.flatMap(({ id, children }) => [id, ...idsOf(children)]);

/** The blocks that show this drawing. */
const blocksWith = (blocks: readonly DocBlock[], drawingId: Id): Id[] =>
  blocks.flatMap(({ id, type, props, children }) => [
    ...(type === DRAWING_BLOCK && props.drawingId === drawingId ? [id] : []),
    ...blocksWith(children, drawingId),
  ]);
