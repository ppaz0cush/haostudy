import { z } from '@hono/zod-openapi';
import type { Id } from '@/domain';
import { CURRENT_WORKSPACE } from '../shared/selection';
import { PLACES } from './places';
import { bringUpToDate } from './table';

export const placeSchema = z.object({
  id: z.string().meta({ description: 'The concept on whose page it is' }),
  title: z.string(),
  as: z.string().meta({
    description:
      'link for a link in the text, else the kind of the drawing: graph, mindmap or excalidraw',
  }),
  drawingId: z.string().optional(),
});
export type Place = z.output<typeof placeSchema>;

/** On which pages of other concepts a link or a drawing leads to this one. */
export async function findPlacesOf(db: D1Database, conceptId: Id): Promise<Place[]> {
  const steps = bringUpToDate(db);
  const results = await db.batch([
    ...steps,
    db
      .prepare(
        `SELECT c.id, c.title, p.drawing_id AS drawingId, u.format FROM (${PLACES}) p
         CROSS JOIN concepts c ON c.workspace_id = ${CURRENT_WORKSPACE} AND c.id = p.page_id
         LEFT JOIN uses u ON u.workspace_id = c.workspace_id AND u.table_name = 'drawings' AND u.record_id = p.drawing_id
         WHERE p.concept_id = ?1 ORDER BY c.title COLLATE NOCASE, c.id, p.drawing_id`,
      )
      .bind(conceptId),
  ]);
  const rows = results.at(-1)!.results as {
    id: Id;
    title: string;
    drawingId: Id | null;
    format: string | null;
  }[];
  return rows.map(({ id, title, drawingId, format }) => ({
    id,
    title,
    as: drawingId ? format || 'drawing' : 'link',
    ...(drawingId && { drawingId }),
  }));
}
