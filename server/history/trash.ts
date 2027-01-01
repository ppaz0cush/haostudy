import type { TableName, TrashEntry, TrashItem, TrashPage } from '@/contract';
import type { CollectionName, Id } from '@/domain';
import { ApiError } from '../http/errors';
import { NAMES } from '../shared/references';
import type { WorkspaceRow } from '../workspaces/workspaces';
import { DELETED_RECORD, deletions, NUMBER_OF_TEXTS } from './deleted';

const PAGE_SIZE = 100;
/** An entry names this many of the things that were deleted. */
const ITEMS_SHOWN = 5;

/** What the user deletes on purpose comes first. Views can belong to a subpage, table views to a folder, choices to a field, and frames to a board. Places on boards and reviews only ever belong to something. */
const RANK = `CASE d.table_name WHEN 'relationships' THEN 1 WHEN 'attempts' THEN 1 WHEN 'savedViews' THEN 1 WHEN 'boardFrames' THEN 1 WHEN 'boardNodes' THEN 2 WHEN 'questionReviews' THEN 2 WHEN 'practiceResults' THEN 2 WHEN 'choices' THEN 1 WHEN 'tableViews' THEN 1 ELSE 0 END`;

interface EntryRow {
  step: string;
  revision: number;
  at: string;
  actor: string;
  total: number;
}

/**
 * What was deleted, latest first: one entry for each step. A step stays here until everything in it exists again or
 * was deleted for good. Taking something off a board is no entry of its own.
 */
export async function readTrash(
  db: D1Database,
  { id, revision }: Pick<WorkspaceRow, 'id' | 'revision'>,
  after: string | undefined,
  limit = PAGE_SIZE,
): Promise<TrashPage> {
  const { results: rows } = await db
    .prepare(
      `WITH steps AS MATERIALIZED (
         SELECT d.step_id AS step, max(d.revision) AS revision, d.at, d.actor FROM (${deletions()}) d
         GROUP BY d.step_id HAVING sum(NOT d.is_back) > 0 AND min(${RANK}) < 2)
       SELECT s.*, (SELECT count(*) FROM steps) AS total FROM steps s
       WHERE (s.revision, s.step) < (?2, ?3) ORDER BY s.revision DESC, s.step DESC LIMIT ?4`,
    )
    .bind(id, ...positionIn(after), limit + 1)
    .all<EntryRow>();
  const page = rows.slice(0, limit);
  const last = rows.length > limit ? page.at(-1) : undefined;
  return {
    revision,
    entries: await describeEntries(db, id, page),
    total: rows[0]?.total ?? 0,
    next: last ? `${last.revision}:${last.step}` : null,
  };
}

function positionIn(after: string | undefined): [revision: number, step: string] {
  if (after === undefined) return [Number.MAX_SAFE_INTEGER, ''];
  const [, revision, step] = /^(\d+):(.+)$/.exec(after) ?? [];
  if (!revision || !step) throw new ApiError('bad_request', 'query.after: not from this list');
  return [Number(revision), step];
}

interface CountRow {
  step: string;
  name: TableName;
  number: number;
  texts?: number;
}

type ItemRow = Omit<TrashItem, 'isBack'> & { step: string; isBack: number; itemCount: number };

async function describeEntries(
  db: D1Database,
  workspaceId: string,
  rows: readonly EntryRow[],
): Promise<TrashEntry[]> {
  if (rows.length === 0) return [];
  const inSteps = 'c.step_id IN (SELECT value FROM json_each(?2))';
  const run = (sql: string) =>
    db.prepare(sql).bind(workspaceId, JSON.stringify(rows.map(({ step }) => step)));
  const [deleted, changed, items] = (await db.batch([
    run(
      `SELECT d.step_id AS step, d.table_name AS name, count(*) AS number, sum(${NUMBER_OF_TEXTS}) AS texts
       FROM (${deletions(inSteps, 'changes_by_step')}) d JOIN ${DELETED_RECORD} WHERE NOT d.is_back GROUP BY d.step_id, d.table_name`,
    ),
    run(
      `SELECT c.step_id AS step, c.table_name AS name, count(*) AS number FROM changes c
       WHERE c.workspace_id = ?1 AND c.kind = 'update' AND c.before IS NOT NULL AND ${inSteps}
       GROUP BY c.step_id, c.table_name`,
    ),
    run(
      `SELECT d.step_id AS step, d.table_name AS "table", d.record_id AS id, d.is_back AS isBack, d.itemCount, ${NAME} AS name
       FROM (
         SELECT d.*, count(*) OVER (PARTITION BY d.step_id) AS itemCount,
           row_number() OVER (PARTITION BY d.step_id ORDER BY d.is_back, d.table_name, d.record_id) AS number
         FROM (SELECT d.*, ${RANK} AS rank, min(${RANK}) OVER (PARTITION BY d.step_id) AS lowest
               FROM (${deletions(inSteps, 'changes_by_step')}) d) d
         WHERE d.rank = d.lowest) d
       JOIN ${DELETED_RECORD} WHERE d.number <= ${ITEMS_SHOWN} ORDER BY d.step_id, d.number`,
    ),
  ])) as unknown as [D1Result<CountRow>, D1Result<CountRow>, D1Result<ItemRow>];
  const deletedIn = Map.groupBy(deleted.results, ({ step }) => step);
  const changedIn = Map.groupBy(changed.results, ({ step }) => step);
  const itemsIn = Map.groupBy(items.results, ({ step }) => step);
  const counts = (found: readonly CountRow[] = []) =>
    Object.fromEntries(found.map(({ name, number }) => [name, number]));
  return rows.map(({ step, at, actor }) => {
    const named = itemsIn.get(step) ?? [];
    return {
      step,
      at,
      actor,
      items: named.map(({ table, id, name, isBack }) => ({
        table,
        id,
        name,
        isBack: isBack === 1,
      })),
      itemCount: named[0]?.itemCount ?? 0,
      deleted: counts(deletedIn.get(step)),
      changed: counts(changedIn.get(step)),
      texts: (deletedIn.get(step) ?? []).reduce((sum, { texts = 0 }) => sum + texts, 0),
    };
  });
}

/** The title of what the deleted record refers to, which may be in the trash as well. */
const titleOf = (field: string, table: 'concepts' | 'questions' = 'concepts') => `coalesce(
  (SELECT t.title FROM ${table} t WHERE t.workspace_id = ?1 AND t.id = r.before->>'$.${field}'),
  (SELECT c.before->>'$.title' FROM changes c INDEXED BY changes_deletions
   WHERE c.workspace_id = ?1 AND c.table_name = '${table}' AND c.record_id = r.before->>'$.${field}'
     AND c.kind = 'delete' AND c.before IS NOT NULL ORDER BY c.revision DESC LIMIT 1),
  'a deleted ${NAMES[table]}')`;

/** Connections and attempts have no name of their own. */
const NAME = `CASE d.table_name
  WHEN 'relationships' THEN
    ${titleOf('sourceId')} || iif(r.before->>'$.directed', ' → ', ' – ') || ${titleOf('targetId')}
  WHEN 'attempts' THEN ${titleOf('questionId', 'questions')}
  WHEN 'practiceResults' THEN ${titleOf('conceptId')}
  ELSE coalesce(r.before->>'$.title', r.before->>'$.name', '') END`;

interface EntryRecord {
  table: CollectionName;
  id: Id;
  kind: 'delete' | 'update';
  dataVersion: number;
  /** As JSON. */
  before: string;
}

const revisionsOfStep = (condition = 'true') =>
  `SELECT c.revision FROM changes c INDEXED BY changes_by_step WHERE c.workspace_id = ?1 AND c.step_id = ?2 AND ${condition}`;

/**
 * Everything that is needed to bring back one entry: what is still deleted, and how the records were that have been
 * changed with it. Two deletions can follow each other so quickly that both are saved at once and a record only
 * remembers the second, so everything that was changed in the same batch counts.
 */
export async function readEntryRecords(
  db: D1Database,
  workspaceId: string,
  step: string,
): Promise<EntryRecord[]> {
  const { results } = await db
    .prepare(
      `SELECT d.table_name AS "table", d.record_id AS id, 'delete' AS kind, r.data_version AS dataVersion, r.before
       FROM (${deletions('c.step_id = ?2', 'changes_by_step')}) d JOIN ${DELETED_RECORD} WHERE NOT d.is_back
       UNION ALL
       SELECT r.table_name, r.record_id, 'update', r.data_version, r.before FROM changes r
       WHERE r.workspace_id = ?1 AND r.kind = 'update' AND r.before IS NOT NULL
         AND r.revision IN (${revisionsOfStep()})
         AND (r.step_id = ?2 OR r.revision IN (${revisionsOfStep("c.kind = 'delete'")}))`,
    )
    .bind(workspaceId, step)
    .all<EntryRecord>();
  return results;
}

/** The same as JSON. An entry with nothing left to bring back does not exist. */
export async function readEntry(
  db: D1Database,
  workspaceId: string,
  step: string,
): Promise<string> {
  const records = await readEntryRecords(db, workspaceId, step);
  if (!records.some(({ kind }) => kind === 'delete')) {
    throw new ApiError('not_found', 'This is not in the trash any more');
  }
  const parts = records.map(
    ({ before, ...record }) => `${JSON.stringify(record).slice(0, -1)},"value":${before}}`,
  );
  return `{"records":[${parts.join(',')}]}`;
}
