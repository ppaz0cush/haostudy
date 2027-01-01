import {
  PARENTS_FIRST,
  TABLE_NAMES,
  type KeptWorkspace,
  type Position,
  type TableName,
  type WorkspaceInfo,
  type WorkspaceSize,
} from '@/contract';
import { nowIso, SPACES, type Space } from '@/domain';
import { ApiError } from '../http/errors';
import { DERIVED_TABLES } from '../maintenance/tables';
import { DEFINITIONS, UNUSED_LISTS } from '../records/definitions';

const WORDS = ['importing', 'current', 'kept'] as const;
type Status = (typeof WORDS)[number];

/**
 * How each workspace has these three in the database, with `$1` in the place of the word. So there can be one current workspace of each kind, and a version of the app
 * from before one of them neither finds nor changes its data. That is why the word comes last in all since the Wiki: the version with only two workspaces takes whatever ends
 * with "current" and does not begin with "draft-" for the main one.
 */
export const STATUS_IN = {
  main: '$1',
  draft: 'draft-$1',
  wiki: '$1-wiki',
  tech: '$1-tech',
  life: '$1-life',
} as const satisfies Record<Space, string>;

export interface WorkspaceRow {
  id: string;
  /** See `STATUS_IN`. */
  status: Status | `draft-${Status}` | `${Status}-${'wiki' | 'tech' | 'life'}`;
  revision: number;
  head: string;
  log_revision: number;
  log_head: string;
  source: string | null;
  created_at: string;
  kept_at: string | null;
  tidied_at: string | null;
  /** `0022_one_model.sql` says what these two are for. Nothing writes them yet. */
  converted_from: string | null;
  start_revision: number;
}

export const positionOf = ({ revision, head }: WorkspaceRow): Position => ({ revision, head });
type WithStatus = Pick<WorkspaceRow, 'status'>;
export const isCurrent = ({ status }: WithStatus): boolean => status.includes('current');
export const isPutAside = ({ status }: WithStatus): boolean => status.includes('kept');
/** Which workspace it is, or was before it was put aside. */
export const spaceOf = ({ status }: WithStatus): Space =>
  SPACES.find((space) => WORDS.some((word) => STATUS_IN[space].replace('$1', word) === status)) ??
  'main';

/**
 * There are no transactions in which one could look first and then decide. Instead, the first statement of a
 * batch sets a column to null when the workspace is not in the expected state. That is not allowed, so the
 * whole batch fails and nothing of it is stored.
 */
export const isRefusedByGuard = (error: unknown): boolean =>
  String(error).includes('NOT NULL constraint failed: workspaces.');

/** For a request about one of the workspaces, there are only those of this one (`spaces.ts`). */
export const findWorkspace = (db: D1Database, id: string): Promise<WorkspaceRow | null> =>
  db
    .prepare(
      "SELECT * FROM workspaces WHERE id = ?1 AND status IN ('current', 'kept', 'importing')",
    )
    .bind(id)
    .first<WorkspaceRow>();

/** Null before there is any data. */
export const findCurrentWorkspace = (db: D1Database): Promise<WorkspaceRow | null> =>
  db.prepare("SELECT * FROM workspaces WHERE status = 'current'").first<WorkspaceRow>();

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
      `SELECT w.id, w.source, w.kept_at AS at, ${['concepts', 'questions', 'boards'].map(count).join(', ')}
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

/** A large import takes several days on the free plan, and somebody may not go on with it every day. */
const ABANDONED_AFTER = 7 * 24 * 60 * 60_000;

/**
 * A workspace that nobody sees until it is activated. It is empty, unless an import of the same `content` from the same
 * source was interrupted. Then it is the one that it has begun to fill. Its history starts with what was imported, so
 * that is what its first head says.
 */
export async function createWorkspace(
  db: D1Database,
  source: string | null,
  content: string | null = null,
): Promise<string> {
  const head = `start_${content ?? crypto.randomUUID()}`;
  const same = "FROM workspaces WHERE status = 'importing' AND head = ?1 AND source IS ?2";
  const find = db.prepare(`SELECT id ${same}`).bind(head, source);
  const create = db
    .prepare(
      `INSERT INTO workspaces (id, status, revision, head, log_revision, log_head, source, created_at)
       SELECT ?3, 'importing', 1, ?1, 1, ?1, ?2, ?4 WHERE NOT EXISTS (SELECT 1 ${same})`,
    )
    .bind(head, source, `wsp_${crypto.randomUUID()}`, nowIso());
  // Looking first needs no writing, which may be used up for today. Two tabs may be creating it at the same moment.
  const found =
    (await find.first<{ id: string }>()) ??
    (await db.batch<{ id: string }>([create, find]))[1]!.results[0]!;

  const { results: abandoned } = await db
    .prepare(
      "SELECT id FROM workspaces WHERE status = 'importing' AND created_at < ?1 AND id <> ?2",
    )
    .bind(new Date(Date.now() - ABANDONED_AFTER).toISOString(), found.id)
    .all<{ id: string }>();
  for (const { id } of abandoned) await deleteWorkspace(db, id);
  return found.id;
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
  if (isCurrent(workspace)) return;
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
  try {
    await db.batch([
      // Always later than before, because the clock of a computer may be set back. It may have been deleted a moment ago, and
      // then this has to fail: no data would be the current one.
      db
        .prepare(
          `UPDATE workspaces SET status = iif(EXISTS (SELECT 1 FROM workspaces WHERE id = ?2), 'kept', NULL),
             kept_at = max(?1, coalesce(
               (SELECT strftime('%Y-%m-%dT%H:%M:%fZ', max(kept_at), '+0.001 seconds') FROM workspaces), ''))
           WHERE status = 'current'`,
        )
        .bind(nowIso(), id),
      db.prepare("UPDATE workspaces SET status = 'current', kept_at = NULL WHERE id = ?1").bind(id),
    ]);
  } catch (error) {
    if (!isRefusedByGuard(error)) throw error;
    throw new ApiError('not_found', 'This data does not exist any more');
  }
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

const RECORD_TABLES = PARENTS_FIRST.toReversed().map((name) => DEFINITIONS[name]);

/** Every table with something of a workspace in it. What refers to others comes before them. */
export const WORKSPACE_TABLES: readonly string[] = [
  ...RECORD_TABLES.flatMap(({ fields }) =>
    Object.values(fields).flatMap((field) => ('table' in field ? [field.table] : [])),
  ),
  ...Object.values(UNUSED_LISTS).flatMap((lists) => lists.map(({ table }) => table)),
  ...RECORD_TABLES.map(({ table }) => table),
  ...DERIVED_TABLES,
  'changes',
  'content_versions',
  'ai_changes',
  'ai_jobs',
];

/** Deletes everything in a workspace for good, except for its files, which others may use as well. */
export async function deleteWorkspace(db: D1Database, id: string): Promise<void> {
  try {
    await db.batch([
      db
        .prepare(
          "UPDATE workspaces SET head = iif(status IN ('kept', 'importing'), head, NULL) WHERE id = ?1",
        )
        .bind(id),
      ...WORKSPACE_TABLES.map((table) =>
        db.prepare(`DELETE FROM ${table} WHERE workspace_id = ?1`).bind(id),
      ),
      db.prepare('DELETE FROM workspaces WHERE id = ?1').bind(id),
    ]);
  } catch (error) {
    if (!isRefusedByGuard(error)) throw error;
    throw new ApiError('forbidden', 'This is the current data, and it cannot be deleted');
  }
}
