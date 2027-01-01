import type { DrawingContent, Id } from '@/domain';
import { toPage, type Page, type PageRequest } from '../shared/pages';
import { notFound } from '../shared/references';
import { CURRENT_WORKSPACE, versionIn } from '../shared/selection';
import { describeContent } from './describe';
import type { DrawingAnswer, ElementsAnswer } from './schema';

/** Few documents show a drawing, so finding these first is much faster than searching all for each drawing. */
const SHOWN = `
  showing AS MATERIALIZED (
    SELECT id, blocks FROM documents
    WHERE workspace_id = ${CURRENT_WORKSPACE} AND instr(blocks, '"drawingId"') > 0
  ),
  owners AS MATERIALIZED (
    SELECT id, title, document_id FROM concepts
    WHERE workspace_id = ${CURRENT_WORKSPACE} AND document_id IN (SELECT id FROM showing)
  )`;

/** Without the content, which can be large and which only the drawing program understands. */
const DRAWING = `json_object(
  'id', t.id,
  'version', ${versionIn('drawings')},
  'text', t.plain_text,
  'shownIn', (
    SELECT json_object('id', o.id, 'title', o.title) FROM showing s JOIN owners o ON o.document_id = s.id
    WHERE instr(s.blocks, '"' || t.id || '"') > 0 LIMIT 1
  ),
  'picture', iif(t.preview IS NULL, NULL, json_object(
    'fileId', t.preview ->> 'attachmentId',
    'width', t.preview -> 'width',
    'height', t.preview -> 'height'
  )),
  'otherVersions', json_array_length(t.conflicts),
  'createdAt', t.created_at,
  'updatedAt', t.updated_at
)`;

const toDrawing = ({ drawing }: { drawing: string }) => JSON.parse(drawing) as DrawingAnswer;

export async function listDrawings(
  db: D1Database,
  { limit, offset }: PageRequest,
): Promise<Page<DrawingAnswer>> {
  const [counted, found] = await db.batch([
    db.prepare(`SELECT count(*) AS total FROM drawings WHERE workspace_id = ${CURRENT_WORKSPACE}`),
    db
      .prepare(
        `WITH ${SHOWN}
         SELECT ${DRAWING} AS drawing FROM drawings t
         WHERE t.workspace_id = ${CURRENT_WORKSPACE}
         ORDER BY t.updated_at DESC, t.id LIMIT ? OFFSET ?`,
      )
      .bind(limit, offset),
  ]);
  const [{ total } = { total: 0 }] = (counted?.results ?? []) as { total: number }[];
  const items = ((found?.results ?? []) as { drawing: string }[]).map(toDrawing);
  return toPage(items, total, offset);
}

export async function getDrawing(db: D1Database, id: Id): Promise<DrawingAnswer> {
  const row = await db
    .prepare(
      `WITH ${SHOWN} SELECT ${DRAWING} AS drawing FROM drawings t
       WHERE t.workspace_id = ${CURRENT_WORKSPACE} AND t.id = ?`,
    )
    .bind(id)
    .first<{ drawing: string }>();
  if (!row) throw notFound('drawings', id);
  return toDrawing(row);
}

/** As JSON, exactly as it was stored. */
export async function getDrawingContent(db: D1Database, id: Id): Promise<string> {
  const row = await db
    .prepare(`SELECT content FROM drawings WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ?`)
    .bind(id)
    .first<{ content: string }>();
  if (!row) throw notFound('drawings', id);
  return row.content;
}

export async function getElements(db: D1Database, id: Id): Promise<ElementsAnswer> {
  const row = await db
    .prepare(
      `SELECT t.content, ${versionIn('drawings')} AS version FROM drawings t
       WHERE t.workspace_id = ${CURRENT_WORKSPACE} AND t.id = ?`,
    )
    .bind(id)
    .first<{ content: string; version: string }>();
  if (!row) throw notFound('drawings', id);
  const content = JSON.parse(row.content) as DrawingContent;
  return { id, version: row.version, elements: describeContent(content) };
}
