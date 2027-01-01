import type { Mention, MentionPage } from '@/contract';
import { conceptLinksIn, DRAWING_BLOCK, type DocBlock, type Id } from '@/domain';
import { toPage } from '../shared/pages';
import { notFound } from '../shared/references';
import { CURRENT_WORKSPACE } from '../shared/selection';
import { PLACES } from '../uses/places';
import { bringUpToDate } from '../uses/table';
import type { MentionRequest } from './schema';

interface Row extends Omit<Mention, 'blockIds'> {
  blocks: string;
  /** What has the link, if it is not the text itself. */
  drawingId: Id | null;
}

const EXISTS = `SELECT 1 FROM concepts WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ?1`;

/** The pages that lead to a concept, by their text or by any drawing on them. */
const LEADING = `SELECT c.id, c.title, d.blocks, p.drawing_id AS drawingId
   FROM (${PLACES}) p CROSS JOIN concepts c ON c.workspace_id = ${CURRENT_WORKSPACE} AND c.id = p.page_id
   CROSS JOIN documents d ON d.workspace_id = c.workspace_id AND d.id = c.document_id
   WHERE p.concept_id = ?1 ORDER BY c.title COLLATE NOCASE, c.id`;

/** The database knows which pages lead to it (`uses/`), and which blocks these are is found here, for the few that do. */
export async function findMentions(
  db: D1Database,
  { of, limit, offset }: MentionRequest,
): Promise<MentionPage> {
  const results = await db.batch([
    db.prepare(EXISTS).bind(of),
    ...bringUpToDate(db),
    db.prepare(LEADING).bind(of),
  ]);
  if (results[0]!.results.length === 0) throw notFound('concepts', of);
  const mentions = new Map<Id, Mention>();
  for (const { blocks: stored, drawingId, ...item } of results.at(-1)!.results as Row[]) {
    const blocks = JSON.parse(stored) as DocBlock[];
    const linking = drawingId
      ? blocksWith(blocks, drawingId)
      : conceptLinksIn(blocks).flatMap(({ conceptId, blockId }) =>
          conceptId === of ? [blockId] : [],
        );
    if (linking.length === 0) continue;
    // Its text can have several drawings with the link, and the link itself.
    const all = new Set([...(mentions.get(item.id)?.blockIds ?? []), ...linking]);
    mentions.set(item.id, { ...item, blockIds: idsOf(blocks).filter((id) => all.has(id)) });
  }
  return toPage([...mentions.values()].slice(offset, offset + limit), mentions.size, offset);
}

const idsOf = (blocks: readonly DocBlock[]): Id[] =>
  blocks.flatMap(({ id, children }) => [id, ...idsOf(children)]);

/** The blocks that show this drawing. */
const blocksWith = (blocks: readonly DocBlock[], drawingId: Id): Id[] =>
  blocks.flatMap(({ id, type, props, children }) => [
    ...(type === DRAWING_BLOCK && props.drawingId === drawingId ? [id] : []),
    ...blocksWith(children, drawingId),
  ]);
