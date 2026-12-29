import type { ContentTable, OwnerlessContent, OwnerlessList } from '@/contract';
import {
  DOCUMENTS_OF_LIVING,
  documentsOfDeleted,
  DRAWINGS_OF_LIVING,
  drawingsOfDeleted,
} from './deleted';

const HOUR = 60 * 60_000;
const SHOWN_AT_ONCE = 200;

/** A new text is saved before the concept that it belongs to, so it has no owner for a moment. */
export const ownerlessBefore = (): string => new Date(Date.now() - HOUR).toISOString();

/**
 * Whether nothing refers to the text in the row `t`: nothing that exists, and nothing in the trash that fulfills
 * the condition.
 */
export const hasNoOwner = (inTrash?: string): string =>
  `(t.id NOT IN (${DOCUMENTS_OF_LIVING}) AND t.id NOT IN (${documentsOfDeleted(inTrash)}))`;

/** Whether one of these texts, or of these earlier versions of texts, shows the drawing in the row `t`. */
export const isShown = (text: string, version: string): string => `(
  EXISTS (SELECT 1 FROM documents d WHERE d.workspace_id = ?1 AND ${text} AND instr(d.blocks, t.id) > 0)
  OR EXISTS (SELECT 1 FROM content_versions v WHERE v.workspace_id = ?1 AND v.table_name = 'documents' AND ${version}
    AND instr(v.refers_to, t.id) > 0))`;

/**
 * Whether the drawing in the row `t` is no board, neither one that exists nor one in the trash that fulfills the condition
 * `inTrash`, and none of these texts shows it. Looking into every text for every drawing takes
 * long, so this is only done for those that no block names: another version of the app may write them down
 * differently.
 */
export const isShownNowhere = (
  text = 'true',
  version = 'true',
  inTrash?: string,
): string => `CASE WHEN t.id IN (SELECT id FROM (${DRAWINGS_OF_LIVING}))
    OR t.id IN (SELECT id FROM (${drawingsOfDeleted(inTrash)}))
    OR t.id IN (
    SELECT j.value FROM documents d, json_tree(d.blocks) j
    WHERE d.workspace_id = ?1 AND ${text} AND instr(d.blocks, 'drw_') > 0 AND j.type = 'text' AND j.value GLOB 'drw_*')
  THEN false ELSE NOT ${isShown(text, version)} END`;

/** Texts and drawings that nobody would ever see again, because nothing leads to them. */
export async function readOwnerless(db: D1Database, workspaceId: string): Promise<OwnerlessList> {
  const find = (table: ContentTable, size: string, condition: string) =>
    db
      .prepare(
        `SELECT '${table}' AS "table", t.id, t.updated_at AS writtenAt, t.written_by AS writtenBy, ${size} AS size,
           substr(t.plain_text, 1, 200) AS excerpt, count(*) OVER () AS total
         FROM ${table} t WHERE t.workspace_id = ?1 AND t.updated_at < ?2 AND ${condition}
         ORDER BY t.updated_at DESC LIMIT ${SHOWN_AT_ONCE}`,
      )
      .bind(workspaceId, ownerlessBefore());
  const results = await db.batch<OwnerlessContent & { total: number }>([
    find('documents', 'length(t.blocks)', hasNoOwner()),
    find('drawings', 'length(t.content)', isShownNowhere()),
  ]);
  return {
    items: results
      .flatMap(({ results: rows }) =>
        rows.map(({ table, id, writtenAt, writtenBy, size, excerpt }) => ({
          table,
          id,
          writtenAt,
          writtenBy,
          size,
          excerpt,
        })),
      )
      .toSorted((a, b) => b.writtenAt.localeCompare(a.writtenAt)),
    total: results.reduce((sum, { results: rows }) => sum + (rows[0]?.total ?? 0), 0),
  };
}
