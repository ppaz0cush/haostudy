import {
  isContentTable,
  type Position,
  type RecordChange,
  type SaveRequest,
  type TableName,
} from '@/contract';
import { nowIso, type Id } from '@/domain';
import { ApiError } from '../http/errors';
import { keepVersions } from '../history/versions';
import { DEFINITIONS } from '../records/definitions';
import { SQL } from '../records/statements';
import { toJsonLists, writeRecords } from '../records/write';
import { readDelta } from './delta';
import { findWorkspace, isRefusedByGuard, positionOf, type WorkspaceRow } from './workspaces';

const DAY = 24 * 60 * 60_000;
/** How long the change log can say what was changed. Deletions stay, because the trash consists of them. */
const LOG_KEPT_FOR = 90 * DAY;

/**
 * Stores changes if the client knows everything that has happened before, all of them or none. Otherwise it
 * fails with `behind` and what the client has missed. The client merges, because it knows what the user was doing.
 */
export async function saveChanges(
  db: D1Database,
  workspaceId: string,
  { since, batch, changes, lost, late }: SaveRequest,
  actor: string,
  /** What has to be stored together with the changes or not at all. */
  alongside: readonly D1PreparedStatement[] = [],
): Promise<Position> {
  const workspace = await findWorkspace(db, workspaceId);
  if (!workspace || !(workspace.status === 'current' || (late && workspace.status === 'kept'))) {
    throw new ApiError('workspace_replaced', 'All data was replaced since then');
  }
  const behind = async (row: WorkspaceRow) =>
    new ApiError('behind', 'Something else was saved in the meantime', {
      json: await readDelta(db, row, since),
    });
  if (workspace.revision !== since.revision || workspace.head !== since.head) {
    throw await behind(workspace);
  }

  const at = nowIso();
  const target = { db, workspaceId, revision: since.revision + 1, actor };
  const versions = await keepVersions(db, workspaceId, changes, { at, actor });
  try {
    await db.batch([
      db
        .prepare(
          `UPDATE workspaces SET revision = iif(status = ?2 AND revision = ?3 AND head = ?4, revision + 1, NULL), head = ?5
           WHERE id = ?1`,
        )
        .bind(workspaceId, workspace.status, since.revision, since.head, batch),
      ...versions,
      ...logChanges(target, changes, batch, at),
      ...logLost(target, lost, batch, at),
      ...writeRecords(target, changes),
      ...tidyUp(db, workspace),
      ...alongside,
    ]);
  } catch (error) {
    if (!isRefusedByGuard(error)) throw error;
    // Somebody was faster between looking and writing.
    const request = { since, batch, changes, lost, late };
    return saveChanges(db, workspaceId, request, actor, alongside);
  }
  return { ...positionOf(workspace), revision: target.revision, head: batch };
}

type Target = Parameters<typeof writeRecords>[0];

/** Notes what is changed, with the records as they still are. Has to run before anything is written. */
function logChanges(
  { db, workspaceId, revision, actor }: Target,
  changes: readonly RecordChange[],
  batch: string,
  at: string,
): D1PreparedStatement[] {
  return [...Map.groupBy(changes, ({ table }) => table)].flatMap(([table, group]) => {
    const log = (ids: readonly Id[], kind: string, join: string) =>
      ids.length === 0
        ? []
        : [
            db
              .prepare(
                `INSERT INTO changes (workspace_id, revision, table_name, record_id, kind, before, batch_id, at, actor)
                 SELECT ?1, ?2, ?3, r.value, ${kind}, iif(t.id IS NULL, NULL, ${before(table)}), ?5, ?6, ?7
                 FROM json_each(?4) r ${join} JOIN ${DEFINITIONS[table].table} t
                 ON t.workspace_id = ?1 AND t.id = r.value WHERE true`,
              )
              .bind(workspaceId, revision, table, JSON.stringify(ids), batch, at, actor),
          ];
    const idsWhere = (isRemoval: boolean) =>
      group.filter(({ value }) => (value === null) === isRemoval).map(({ id }) => id);
    return [
      ...log(idsWhere(false), `iif(t.id IS NULL, 'create', 'update')`, 'LEFT'),
      // Deleting what is gone already is no change. "CROSS" makes SQLite begin with the ids, and not read the whole table.
      ...log(idsWhere(true), `'delete'`, 'CROSS'),
    ];
  });
}

/** Documents and drawings have versions of their own, and would make the log too large. */
const before = (table: TableName): string => (isContentTable(table) ? 'NULL' : SQL[table].record);

/** Two people never edit at once here, but the user on two computers may. The edit that lost is not forgotten. */
const logLost = (
  { db, workspaceId, revision, actor }: Target,
  lost: readonly RecordChange[],
  batch: string,
  at: string,
): D1PreparedStatement[] =>
  toJsonLists(lost).map((list) =>
    db
      .prepare(
        `INSERT OR IGNORE INTO changes (workspace_id, revision, table_name, record_id, kind, before, batch_id, at, actor)
         SELECT ?1, ?2, r.value->>'$.table', r.value->>'$.id', 'lost', r.value->'$.value', ?4, ?5, ?6
         FROM json_each(?3) r`,
      )
      .bind(workspaceId, revision, list, batch, at, actor),
  );

/** Once a day, forgets changes that are so old that nobody will ask for them. */
function tidyUp(db: D1Database, { id, tidied_at }: WorkspaceRow): D1PreparedStatement[] {
  const now = Date.now();
  if (tidied_at && now - Date.parse(tidied_at) < DAY) return [];
  const limit = new Date(now - LOG_KEPT_FOR).toISOString();
  const latest = (column: string) =>
    `coalesce((SELECT ${column} FROM changes WHERE workspace_id = ?1 AND at < ?2 ORDER BY revision DESC LIMIT 1), log_${column === 'batch_id' ? 'head' : 'revision'})`;
  return [
    db
      .prepare(
        `UPDATE workspaces SET log_revision = ${latest('revision')}, log_head = ${latest('batch_id')}, tidied_at = ?3 WHERE id = ?1`,
      )
      .bind(id, limit, new Date(now).toISOString()),
    db
      .prepare(
        `DELETE FROM changes WHERE workspace_id = ?1 AND kind <> 'delete'
         AND revision <= (SELECT log_revision FROM workspaces WHERE id = ?1)`,
      )
      .bind(id),
  ];
}
