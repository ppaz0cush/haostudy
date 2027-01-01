import {
  currentSchemaVersion,
  isContentTable,
  type Position,
  type RecordChange,
  type SaveRequest,
  type TableName,
} from '@/contract';
import { COLLECTION_NAMES, nowIso, type Id } from '@/domain';
import { ApiError } from '../http/errors';
import { tidyUp } from '../history/retention';
import { keepVersions } from '../history/versions';
import { DEFINITIONS } from '../records/definitions';
import { SQL } from '../records/statements';
import { isStorable } from '../records/validate';
import { toJsonLists, writeRecords } from '../records/write';
import { readDelta } from './delta';
import { areShared, planAlignment, planForOther, type Part } from './shared-kinds';
import { requireSuitable } from './spaces';
import {
  findWorkspace,
  isCurrent,
  isPutAside,
  isRefusedByGuard,
  positionOf,
  type WorkspaceRow,
} from './workspaces';

interface Together {
  /** What an AI makes them for. */
  job?: Id | null;
  /** What has to be stored together with them or not at all. */
  alongside?: readonly D1PreparedStatement[];
  /** The caller has just read it, which saves a trip to the database. When somebody was faster since, the guard notices. */
  known?: WorkspaceRow;
}

/**
 * Stores changes if the client knows everything that has happened before, all of them or none. Otherwise it
 * fails with `behind` and what the client has missed. The client merges, because it knows what the user was doing.
 */
export async function saveChanges(
  db: D1Database,
  workspaceId: string,
  request: SaveRequest,
  actor: string,
  { job = null, alongside = [], known }: Together = {},
  attempt = 1,
): Promise<Position> {
  const { since, batch, changes, lost, late } = request;
  let workspace = known ?? (await findWorkspace(db, workspaceId));
  const isForBoth = workspace !== null && areShared(workspace, changes);
  // Otherwise this would replace a version of a kind in the other workspace that nobody has seen here.
  if (isForBoth && (await alignKinds(db, actor))) workspace = await findWorkspace(db, workspaceId);
  if (!workspace || !(isCurrent(workspace) || (late && isPutAside(workspace)))) {
    throw new ApiError('workspace_replaced', 'All data was replaced since then');
  }
  requireSuitable(workspace, changes);
  if (workspace.revision !== since.revision || workspace.head !== since.head) {
    throw await behind(db, workspace, since);
  }

  const at = nowIso();
  const versions = await keepVersions(db, workspaceId, changes, { at, actor, job });
  const other = isForBoth ? await planForOther(db, changes) : null;
  try {
    await db.batch([
      ...store(db, { workspace, changes, lost }, { batch, at, actor }, versions),
      ...(other ? store(db, other, { batch, at, actor }) : []),
      ...tidyUp(db, workspace),
      ...alongside,
    ]);
  } catch (error) {
    if (!isRefusedByGuard(error)) throw error;
    // Somebody was faster between looking and writing. When that was in the other workspace, this one says nothing about it.
    if (!other || attempt >= ATTEMPTS) throw await behind(db, workspace, since);
    return saveChanges(db, workspaceId, request, actor, { job, alongside }, attempt + 1);
  }
  return { ...positionOf(workspace), revision: since.revision + 1, head: batch };
}

/** Whoever saves tries it again then. */
const ATTEMPTS = 4;

const behind = async (db: D1Database, workspace: WorkspaceRow, since: Position) =>
  new ApiError('behind', 'Something else was saved in the meantime', {
    json: await readDelta(db, workspace, since),
  });

/** Makes the kinds of line of both workspaces the same, and says whether that was necessary. */
export async function alignKinds(db: D1Database, actor: string): Promise<boolean> {
  const parts = await planAlignment(db);
  if (parts.length === 0) return false;
  const about = { batch: crypto.randomUUID(), at: nowIso(), actor };
  try {
    await db.batch(parts.flatMap((part) => store(db, part, about)));
  } catch (error) {
    // Somebody else has saved something, or has done the same. It is looked at again before the next change of a kind.
    if (!isRefusedByGuard(error)) throw error;
  }
  return true;
}

interface About {
  batch: string;
  at: string;
  actor: string;
}

/** Statements that store changes in one workspace. The first one fails when that is not as it was read. */
function store(
  db: D1Database,
  { workspace: { id, status, revision, head }, changes, lost }: Part,
  { batch, at, actor }: About,
  versions: readonly D1PreparedStatement[] = [],
): D1PreparedStatement[] {
  const target = { db, workspaceId: id, revision: revision + 1, actor };
  return [
    db
      .prepare(
        `UPDATE workspaces SET revision = iif(status = ?2 AND revision = ?3 AND head = ?4, revision + 1, NULL), head = ?5
         WHERE id = ?1`,
      )
      .bind(id, status, revision, head, batch),
    ...versions,
    ...logChanges(target, changes, batch, at),
    ...logLost(target, lost, batch, at),
    ...writeRecords(target, changes),
  ];
}

type Target = Parameters<typeof writeRecords>[0];

/**
 * Notes what is changed, with the records as they still are. Has to run before anything is written. When a deleted record
 * was never saved as it was at last (`last`), the log looks as if that had happened right before.
 */
function logChanges(
  { db, workspaceId, revision, actor }: Target,
  changes: readonly RecordChange[],
  batch: string,
  at: string,
): D1PreparedStatement[] {
  // Everything that a program deletes at once is one entry of the trash, unless it says otherwise.
  const deletesWithoutStep = changes.some(
    ({ table, value, step }) => value === null && !step && isMetadata(table),
  );
  const stepOf = ({ step }: RecordChange) => step ?? (deletesWithoutStep ? batch : null);
  return [...Map.groupBy(changes, ({ table }) => table)].flatMap(([table, group]) => {
    const log = (logged: readonly RecordChange[], kind: string, join: string, withStep = true) =>
      logged.length === 0
        ? []
        : [
            db
              .prepare(
                `INSERT INTO changes (workspace_id, revision, table_name, record_id, kind, batch_id, step_id, at, actor, data_version, before)
                 SELECT ?1, ?2, ?3, r.value->>0, ${kind}, ?5, r.value->>1, ?6, ?7, ?8, iif(t.id IS NULL, NULL, ${before(table)})
                 FROM json_each(?4) r ${join} JOIN ${DEFINITIONS[table].table} t
                 ON t.workspace_id = ?1 AND t.id = r.value->>0 WHERE true`,
              )
              .bind(
                workspaceId,
                revision,
                table,
                JSON.stringify([
                  ...new Map(logged.map((one) => [one.id, withStep ? stepOf(one) : null])),
                ]),
                batch,
                at,
                actor,
                currentSchemaVersion(),
              ),
          ];
    const stored = group.filter(({ value }) => value !== null);
    const removed = group.filter(({ value }) => value === null);
    const [unseen = [], seen = []] = [true, false].map((isUnseen) =>
      removed.filter((one) => isUnseen === (one.last !== undefined && isStorable(one, one.last))),
    );
    const last = unseen.map((one) => ({ id: one.id, step: stepOf(one), record: one.last }));
    return [
      ...log(stored, `iif(t.id IS NULL, 'create', 'update')`, 'LEFT'),
      // Deleting what is gone already is no change. "CROSS" makes SQLite begin with the ids, and not read the whole table.
      ...log(seen, `'delete'`, 'CROSS'),
      ...log(unseen, `'update'`, 'CROSS', false),
      ...toJsonLists(last).map((list) =>
        db
          .prepare(
            `INSERT INTO changes (workspace_id, revision, table_name, record_id, kind, batch_id, step_id, at, actor, data_version, before)
             SELECT ?1, ?2, ?3, r.value->>'$.id', 'delete', ?5, r.value->>'$.step', ?6, ?7, ?8, r.value->'$.record' FROM json_each(?4) r`,
          )
          .bind(workspaceId, revision, table, list, batch, at, actor, currentSchemaVersion()),
      ),
    ];
  });
}

const isMetadata = (table: TableName): boolean =>
  (COLLECTION_NAMES as readonly TableName[]).includes(table);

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
        `INSERT OR IGNORE INTO changes (workspace_id, revision, table_name, record_id, kind, batch_id, at, actor, data_version, before)
         SELECT ?1, ?2, r.value->>'$.table', r.value->>'$.id', 'lost', ?4, ?5, ?6, ?7, r.value->'$.value'
         FROM json_each(?3) r`,
      )
      .bind(workspaceId, revision, list, batch, at, actor, currentSchemaVersion()),
  );
