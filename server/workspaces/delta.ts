import { CONTENT_TABLES, TABLE_NAMES, type Position, type TableName } from '@/contract';
import type { Id } from '@/domain';
import { DEFINITIONS } from '../records/definitions';
import { SQL } from '../records/statements';
import type { WorkspaceRow } from './workspaces';

/** Loading everything is faster than so many changes. */
const MAX_CHANGES = 3000;

/** Loaded on demand, so the client only learns that they have changed. */
const WITHOUT_VALUE: readonly TableName[] = [...CONTENT_TABLES, 'attachments'];

const START_OVER = '{"reload":true}';

/**
 * For whoever changes stored records with SQL in any workspace, which the log knows nothing about. Then nobody's position is part of the
 * history any more, and every browser loads everything again. `?1` is a name that was never used before. The head of an
 * unfinished import says what is imported, so it stays.
 */
export const LOAD_AGAIN = `UPDATE workspaces SET head = ?1, log_head = ?1, log_revision = revision
  WHERE status NOT LIKE '%importing%'`;

/**
 * Whether the log says everything that has happened in the workspace `w` since the position in the row `p`. It does not when that is no part of the history, for example because the
 * database was set back, or when it is too long ago.
 */
export const IS_IN_LOG = `(
  (p.revision = w.log_revision AND p.head = w.log_head)
  OR (p.revision > w.log_revision AND EXISTS (
    SELECT 1 FROM changes c WHERE c.workspace_id = w.id AND c.revision = p.revision AND c.batch_id = p.head
  ))
)`;

interface LogRow {
  table_name: TableName;
  record_id: Id;
  revision: number;
  batch_id: string;
}

/**
 * Everything that has changed since a position, as JSON (`Delta`), or that everything has to be loaded again
 * (`StartOver`). That is the case when the position is not part of this workspace's history, for example because the
 * database was set back to an earlier point, or when it is too long ago.
 */
export async function readDelta(
  db: D1Database,
  { id }: WorkspaceRow,
  since: Position,
): Promise<string> {
  const newer = `workspace_id = ?1 AND revision > ?2 AND kind <> 'lost'`;
  // One batch, because all of it has to be from the same moment.
  const [rows, known, log, ...values] = await db.batch([
    db.prepare('SELECT * FROM workspaces WHERE id = ?1').bind(id),
    db
      .prepare(
        'SELECT 1 FROM changes WHERE workspace_id = ?1 AND revision = ?2 AND batch_id = ?3 LIMIT 1',
      )
      .bind(id, since.revision, since.head),
    db
      .prepare(
        `SELECT table_name, record_id, max(revision) AS revision, batch_id FROM changes
         WHERE ${newer} GROUP BY table_name, record_id LIMIT ${MAX_CHANGES + 1}`,
      )
      .bind(id, since.revision),
    ...TABLE_NAMES.map((name) =>
      db
        .prepare(
          `SELECT t.id, ${WITHOUT_VALUE.includes(name) ? 'NULL' : SQL[name].record} AS record
           FROM ${DEFINITIONS[name].table} t WHERE t.workspace_id = ?1
           AND t.id IN (SELECT record_id FROM changes WHERE ${newer} AND table_name = ?3)`,
        )
        .bind(id, since.revision, name),
    ),
  ]);
  const workspace = rows?.results[0] as WorkspaceRow | undefined;
  if (!workspace) return START_OVER;
  const isStart = since.revision === workspace.log_revision && since.head === workspace.log_head;
  const isPartOfHistory =
    isStart || (since.revision > workspace.log_revision && known!.results.length > 0);
  const entries = log!.results as unknown as LogRow[];
  if (!isPartOfHistory || entries.length > MAX_CHANGES) return START_OVER;

  const current = new Map(
    TABLE_NAMES.map((name, index) => [
      name,
      new Map(
        (values[index]!.results as { id: Id; record: string | null }[]).map((row) => [
          row.id,
          row.record,
        ]),
      ),
    ]),
  );
  const changes = entries.map(({ table_name: table, record_id: recordId, batch_id: batch }) => {
    const about = JSON.stringify({ table, id: recordId, batch }).slice(0, -1);
    const record = current.get(table)?.get(recordId);
    if (record === undefined) return `${about},"value":null}`;
    return record === null ? `${about}}` : `${about},"value":${record}}`;
  });
  const { revision, head } = workspace;
  return `${JSON.stringify({ revision, head }).slice(0, -1)},"changes":[${changes.join(',')}]}`;
}
