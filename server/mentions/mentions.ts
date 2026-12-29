import type { Mention, MentionPage } from '@/contract';
import { linksIn, linksInDrawing, type DocBlock } from '@/domain';
import { prepareConceptOrQuestion, requireConceptOrQuestion } from '../shared/concept-or-question';
import { toPage } from '../shared/pages';
import { CURRENT_WORKSPACE } from '../shared/selection';
import type { MentionRequest } from './schema';

interface Row extends Omit<Mention, 'blockIds'> {
  blocks: string;
}

/** Records with a text that contains the address `?2` somewhere, except the one that it belongs to. */
const withAddress = (type: Mention['type'], table: string, textId: string) =>
  `SELECT '${type}' AS type, t.id, t.title, t.archived_at AS archivedAt, d.blocks
   FROM ${table} t CROSS JOIN documents d ON d.workspace_id = t.workspace_id AND d.id = t.${textId}
   WHERE t.workspace_id = ${CURRENT_WORKSPACE} AND t.id <> ?1 AND instr(d.blocks, ?2) > 0`;

/** The same of the boards that are drawings. */
const BOARDS = `SELECT 'board' AS type, b.id, b.name AS title, NULL AS archivedAt, d.content AS blocks
   FROM board_drawings l CROSS JOIN boards b ON b.workspace_id = l.workspace_id AND b.id = l.board_id
   CROSS JOIN drawings d ON d.workspace_id = l.workspace_id AND d.id = l.drawing_id
   WHERE l.workspace_id = ${CURRENT_WORKSPACE} AND instr(d.content, ?2) > 0`;

/**
 * Reads all texts, which takes a few milliseconds. The database only finds the address, which can also be the beginning of a
 * longer one or something that a text says. Whether it is a link is decided here, for the few that have it.
 */
export async function findMentions(
  db: D1Database,
  { of, limit, offset }: MentionRequest,
): Promise<MentionPage> {
  const [starts, found] = await db.batch([
    prepareConceptOrQuestion(db, of),
    db
      .prepare(
        `SELECT * FROM (
           ${withAddress('question', 'questions', 'answer_document_id')}
           UNION ALL
           ${withAddress('concept', 'concepts', 'document_id')}
           UNION ALL
           ${BOARDS}
         ) ORDER BY type DESC, title COLLATE NOCASE, id`,
      )
      .bind(of, `s/${of}`),
  ]);
  requireConceptOrQuestion(starts, of);
  const mentions = ((found?.results ?? []) as unknown as Row[]).flatMap(
    ({ blocks, ...item }): Mention[] => {
      if (item.type === 'board') {
        return linksInDrawing(blocks).some(({ id }) => id === of)
          ? [{ ...item, blockIds: [] }]
          : [];
      }
      const links = linksIn(JSON.parse(blocks) as DocBlock[]).filter(({ id }) => id === of);
      const blockIds = [...new Set(links.map(({ blockId }) => blockId))];
      return blockIds.length > 0 ? [{ ...item, blockIds }] : [];
    },
  );
  return toPage(mentions.slice(offset, offset + limit), mentions.length, offset);
}
