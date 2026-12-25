import {
  PARENTS_FIRST,
  TABLE_NAMES,
  type KeptWorkspace,
  type Position,
  type TableName,
  type WorkspaceInfo,
  type WorkspaceSize,
} from '@/contract';
import { nowIso } from '@/domain';
import { ApiError } from '../http/errors';
import { DEFINITIONS } from '../records/definitions';

export interface WorkspaceRow {
  id: string;
  status: 'importing' | 'current' | 'kept';
  revision: number;
  head: string;
  log_revision: number;
  log_head: string;
  source: string | null;
  created_at: string;
  kept_at: string | null;
  tidied_at: string | null;
}

export const positionOf = ({ revision, head }: WorkspaceRow): Position => ({ revision, head });

/**
 * There are no transactions in which one could look first and then decide. Instead, the first statement of a
 * batch sets a column to null when the workspace is not in the expected state. That is not allowed, so the
 * whole batch fails and nothing of it is stored.
 */
export const isRefusedByGuard = (error: unknown): boolean =>
  String(error).includes('NOT NULL constraint failed: workspaces.');

export const findWorkspace = (db: D1Database, id: string): Promise<WorkspaceRow | null> =>
  db.prepare('SELECT * FROM workspaces WHERE id = ?1').bind(id).first<WorkspaceRow>();

/** Any workspace, also one that was put aside. */
export async function requireWorkspace(db: D1Database, id: string): Promise<WorkspaceRow> {
  const workspace = await findWorkspace(db, id);
  if (!workspace) throw new ApiError('not_found', 'This data is no longer stored');
  return workspace;
}

/** The current workspace with a list of the earlier ones; null before there is any data. */
export async function describeCurrentWorkspace(db: D1Database): Promise<WorkspaceInfo | null> {
  const count = (table: string) =>
    `(SELECT count(*) FROM ${table} r WHERE r.workspace_id = w.id) AS ${table}`;
  const [current, kept] = await db.batch([
    db.prepare("SELECT * FROM workspaces WHERE status = 'current'"),
    db.prepare(
      `SELECT w.id, w.revision, w.head, w.source, w.kept_at AS at, ${['concepts', 'questions', 'boards'].map(count).join(', ')}
       FROM workspaces w WHERE w.status = 'kept' ORDER BY w.kept_at DESC, w.id`,
    ),
  ]);
  const workspace = current?.results[0] as WorkspaceRow | undefined;
  if (!workspace) return null;
  const { id, source, created_at: createdAt } = workspace;
  const earlier = (kept?.results ?? []) as (Omit<KeptWorkspace, 'counts'> & WorkspaceSize)[];
  return {
    id,
    createdAt,
    source,
    ...positionOf(workspace),
    kept: earlier.map(({ concepts, questions, boards, ...rest }) => ({
      ...rest,
      counts: { concepts, questions, boards },
    })),
  };
}

const ABANDONED_AFTER = 24 * 60 * 60_000;

/** An empty workspace that nobody sees until it is activated. */
export async function createWorkspace(db: D1Database, source: string | null): Promise<string> {
  const { results: abandoned } = await db
    .prepare("SELECT id FROM workspaces WHERE status = 'importing' AND created_at < ?1")
    .bind(new Date(Date.now() - ABANDONED_AFTER).toISOString())
    .all<{ id: string }>();
  for (const { id } of abandoned) await deleteWorkspace(db, id);

  const id = `wsp_${crypto.randomUUID()}`;
  const head = `start_${crypto.randomUUID()}`;
  await db
    .prepare(
      `INSERT INTO workspaces (id, status, revision, head, log_revision, log_head, source, created_at)
       VALUES (?1, 'importing', 1, ?2, 1, ?2, ?3, ?4)`,
    )
    .bind(id, head, source, nowIso())
    .run();
  return id;
}

/**
 * Makes a workspace the current one and keeps the one before, in one step. `counts` protects from
 * switching to an import that is not complete.
 */
export async function activateWorkspace(
  db: D1Database,
  id: string,
  counts: Partial<Record<TableName, number>> = {},
): Promise<void> {
  const workspace = await requireWorkspace(db, id);
  if (workspace.status === 'current') return;
  const found = await countRecords(db, id);
  const wrong = TABLE_NAMES.filter(
    (table) => counts[table] !== undefined && counts[table] !== found[table],
  );
  if (wrong.length > 0) {
    throw new ApiError(
      'inconsistent',
      `The data is not complete: ${wrong.map((table) => `${found[table]} of ${counts[table]} ${table}`).join(', ')}`,
    );
  }
  await db.batch([
    // Always later than before, because the clock of a computer may be set back.
    db
      .prepare(
        `UPDATE workspaces SET status = 'kept', kept_at = max(?1, coalesce(
           (SELECT strftime('%Y-%m-%dT%H:%M:%fZ', max(kept_at), '+0.001 seconds') FROM workspaces), ''))
         WHERE status = 'current'`,
      )
      .bind(nowIso()),
    db.prepare("UPDATE workspaces SET status = 'current', kept_at = NULL WHERE id = ?1").bind(id),
  ]);
}

async function countRecords(
  db: D1Database,
  workspaceId: string,
): Promise<Record<TableName, number>> {
  const results = await db.batch<{ number: number }>(
    TABLE_NAMES.map((name) =>
      db
        .prepare(
          `SELECT count(*) AS number FROM ${DEFINITIONS[name].table} WHERE workspace_id = ?1`,
        )
        .bind(workspaceId),
    ),
  );
  return Object.fromEntries(
    TABLE_NAMES.map((name, index) => [name, results[index]?.results[0]?.number ?? 0]),
  ) as Record<TableName, number>;
}

/** Deletes everything in a workspace for good, except for its files, which others may use as well. */
export async function deleteWorkspace(db: D1Database, id: string): Promise<void> {
  const tables = PARENTS_FIRST.toReversed().map((name) => DEFINITIONS[name]);
  const lists = tables.flatMap(({ fields }) =>
    Object.values(fields).flatMap((field) => ('table' in field ? [field.table] : [])),
  );
  const everything = [...lists, ...tables.map(({ table }) => table), 'changes', 'content_versions'];
  try {
    await db.batch([
      db
        .prepare("UPDATE workspaces SET head = iif(status <> 'current', head, NULL) WHERE id = ?1")
        .bind(id),
      ...everything.map((table) =>
        db.prepare(`DELETE FROM ${table} WHERE workspace_id = ?1`).bind(id),
      ),
      db.prepare('DELETE FROM workspaces WHERE id = ?1').bind(id),
    ]);
  } catch (error) {
    if (!isRefusedByGuard(error)) throw error;
    throw new ApiError('forbidden', 'This is the current data, and it cannot be deleted');
  }
}
