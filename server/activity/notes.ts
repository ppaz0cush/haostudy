import { currentSchemaVersion, isContentTable, type Settings, type TableName } from '@/contract';
import { nowIso, type Id } from '@/domain';
import { DEFINITIONS } from '../records/definitions';
import { PAGE_STATE } from '../render/state';
import { SQL } from '../records/statements';
import type { Job } from './jobs';

/**
 * Writes down what a job (?1) makes of the records in `source`: how each of them was before and is after it. When it has
 * changed a record earlier and nobody else has since, that note goes on, so that a text written in ten steps is one change.
 * Something deleted is still as the job has left it when nobody has deleted it once more.
 */
const noteFrom = (source: string) => `
  INSERT INTO ai_changes
    (workspace_id, table_name, record_id, first_revision, revision, job_id, data_version, before, after)
  SELECT c.workspace_id, c.table_name, c.record_id, coalesce(
    (SELECT iif(n.job_id = ?1 AND n.data_version = ?2 AND n.after IS c.before AND (n.after IS NOT NULL OR NOT EXISTS (
         SELECT 1 FROM changes d WHERE d.workspace_id = n.workspace_id AND d.table_name = n.table_name
         AND d.record_id = n.record_id AND d.kind = 'delete' AND d.revision > n.revision)), n.first_revision, NULL)
     FROM ai_changes n
     WHERE n.workspace_id = c.workspace_id AND n.table_name = c.table_name AND n.record_id = c.record_id
     ORDER BY n.first_revision DESC LIMIT 1), c.revision), c.revision, ?1, ?2, c.before, c.after
  FROM (${source}) c WHERE true
  ON CONFLICT (workspace_id, table_name, record_id, first_revision)
  DO UPDATE SET revision = excluded.revision, after = excluded.after, undone = 0, stayed = NULL`;

/** How a record in the row \`c\` of "changes" was before, and how it is now. */
function statesOf(table: TableName): { before: string; after: string } {
  const present = (state: string) =>
    `(SELECT ${state} FROM ${DEFINITIONS[table].table} t WHERE t.workspace_id = c.workspace_id AND t.id = c.record_id)`;
  if (!isContentTable(table)) return { before: 'c.before', after: present(SQL[table].record) };
  // What was replaced has just been kept, and is the latest of its versions, or a job has written it and goes on.
  const latest = (column: string, source: string) =>
    `SELECT max(CAST(${column} AS INTEGER)) FROM ${source} s
     WHERE s.workspace_id = c.workspace_id AND s.table_name = c.table_name AND s.record_id = c.record_id`;
  const replaced = `SELECT max(revision) FROM (SELECT (${latest('s.revision', 'content_versions')}) AS revision
    UNION ALL ${latest('s.after', 'ai_changes')})`;
  return {
    before: `iif(c.kind = 'create', NULL, CAST((${replaced}) AS TEXT))`,
    after: present('CAST(t.revision AS TEXT)'),
  };
}

interface Batch {
  workspaceId: string;
  revision: number;
  /** Who makes it. */
  actor: string;
}

/**
 * Statements that note everything in a batch, from what the history has about it. So nothing that is ever stored can be
 * forgotten here. They have to run after the batch, in the same step.
 */
export const noteBatch = (
  db: D1Database,
  { workspaceId, revision }: Omit<Batch, 'actor'>,
  jobId: Id,
  tables: ReadonlySet<TableName>,
): D1PreparedStatement[] =>
  [...tables].map((table) => {
    const { before, after } = statesOf(table);
    return db
      .prepare(
        noteFrom(`SELECT c.workspace_id, c.table_name, c.record_id, c.revision, ${before} AS before, ${after} AS after
          FROM changes c WHERE c.workspace_id = ?3 AND c.revision = ?4 AND c.table_name = ?5`),
      )
      .bind(jobId, currentSchemaVersion(), workspaceId, revision, table);
  });

/** Notes a batch for the job, which has gone on by it. */
export const noteChanges = (
  db: D1Database,
  batch: Batch,
  job: Job,
  tables: ReadonlySet<TableName>,
): D1PreparedStatement[] => [goOn(db, job, batch.actor), ...noteBatch(db, batch, job.id, tables)];

/** Notes settings that are about to be changed for a job, which goes on by it. */
export const noteSettings = (
  db: D1Database,
  actor: string,
  job: Job,
  settings: Settings,
): D1PreparedStatement[] => [
  goOn(db, job, actor),
  noteValues(
    db,
    job.id,
    Object.entries(settings).map(([name, value]) => [name, JSON.stringify(value)]),
  ),
];

/**
 * Notes what settings are about to become, as JSON. They belong to no workspace and have no revision, so the notes about each
 * of them are counted. Has to run before.
 */
export const noteValues = (
  db: D1Database,
  jobId: Id,
  values: readonly (readonly [name: string, value: string])[],
): D1PreparedStatement =>
  db
    .prepare(
      noteFrom(`SELECT w.id AS workspace_id, 'settings' AS table_name, r.key AS record_id,
          1 + coalesce((SELECT max(p.revision) FROM ai_changes p
            WHERE p.workspace_id = w.id AND p.table_name = 'settings' AND p.record_id = r.key), 0) AS revision,
          s.value AS before, r.value AS after
        FROM workspaces w CROSS JOIN json_each(?3) r LEFT JOIN settings s ON s.name = r.key
        WHERE w.status = 'current' AND s.value IS NOT r.value`),
    )
    .bind(jobId, currentSchemaVersion(), JSON.stringify(Object.fromEntries(values)));

/**
 * Notes what has become of pages of Render, of which each was as the database has said `before`. They belong to no workspace and have no revision either. Has to run after the change, in
 * the same step.
 */
export const notePages = (
  db: D1Database,
  jobId: Id,
  pages: readonly (readonly [id: Id, before: string | null])[],
): D1PreparedStatement =>
  db
    .prepare(
      noteFrom(`SELECT w.id AS workspace_id, 'renderPages' AS table_name, r.value->>0 AS record_id,
          1 + coalesce((SELECT max(p.revision) FROM ai_changes p
            WHERE p.workspace_id = w.id AND p.table_name = 'renderPages' AND p.record_id = r.value->>0), 0) AS revision,
          r.value->>1 AS before, (SELECT ${PAGE_STATE} FROM render_pages p WHERE p.id = r.value->>0) AS after
        FROM workspaces w CROSS JOIN json_each(?3) r
        WHERE w.status = 'current' AND (SELECT ${PAGE_STATE} FROM render_pages p WHERE p.id = r.value->>0) IS NOT r.value->>1`),
    )
    .bind(jobId, currentSchemaVersion(), JSON.stringify(pages));

/**
 * The job lasts longer by it. When all data were replaced in the meantime, there is no such job in the new ones yet. When the user has
 * undone it in the meantime, this fails, and with it the whole change (`DATABASE_ERRORS`).
 */
export const goOn = (
  db: D1Database,
  { id, sessionId, title }: Job,
  actor: string,
): D1PreparedStatement =>
  db
    .prepare(
      `INSERT INTO ai_jobs (workspace_id, id, session_id, actor, title, started_at, changed_at)
       SELECT w.id, ?1, ?2, ?3, ?4, ?5, ?5 FROM workspaces w WHERE w.status = 'current'
       ON CONFLICT (workspace_id, id) DO UPDATE SET changed_at = iif(ai_jobs.undone_at IS NULL, excluded.changed_at, NULL)`,
    )
    .bind(id, sessionId, actor, title, nowIso());
