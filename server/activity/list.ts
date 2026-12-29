import { TABLE_NAMES, type ActivityType, type AiJob, type AiJobPage } from '@/contract';
import type { Id } from '@/domain';
import {
  DRAWINGS_OF_LIVING,
  drawingsOfDeleted,
  TEXTS_OF_LIVING,
  textsOfDeleted,
} from '../history/deleted';
import { LATEST_OF_JOB, NOTES_KEPT_FOR } from '../history/retention';
import { toPage, type PageRequest } from '../shared/pages';
import { allOf, CURRENT_WORKSPACE, isOneOf } from '../shared/selection';
import { nameThings, typeOf, type Ref } from './names';
import { noSuchJob } from './outline';
import { RANK, THINGS, type Did } from './things';

/** A job names so many of its things. More are looked at, because what belongs to one of them is not named as well. */
const THINGS_SHOWN = 5;
const THINGS_READ = 12;

interface JobRow {
  workspace_id: Id;
  id: Id;
  actor: string;
  title: string;
  started_at: string;
  changed_at: string;
  undone_at: string | null;
  undone_by: string | null;
  brought_back_at: string | null;
  brought_back_by: string | null;
  /** How much of what undoing has done could be brought back. */
  undoings: number;
}
interface GroupRow {
  job: Id;
  table: Ref['table'];
  did: Did | null;
  number: number;
  open: number;
  done: number;
  stays: number;
  /** The first of them, as `[place, id]`. */
  first: string;
}

const JOBS = `SELECT j.*, (SELECT count(*) FROM ai_changes n INDEXED BY ai_changes_by_job
    WHERE n.workspace_id = j.workspace_id AND n.job_id = j.id || '/undo' AND n.undone <> 1) AS undoings
  FROM ai_jobs j WHERE j.workspace_id = ${CURRENT_WORKSPACE}`;

/** The jobs that have changed the record ?2, one of its texts, or a drawing in them, or the drawing that it is. */
const JOBS_ABOUT = `
  WITH texts AS MATERIALIZED (
    SELECT id FROM (${TEXTS_OF_LIVING}) WHERE owner_id = ?2
    UNION SELECT id FROM (${textsOfDeleted('c.record_id = ?2')})),
  things AS MATERIALIZED (
    SELECT ?2 AS id UNION SELECT id FROM texts
    UNION SELECT id FROM (${DRAWINGS_OF_LIVING}) WHERE owner_id = ?2
    UNION SELECT id FROM (${drawingsOfDeleted('c.record_id = ?2')})
    UNION SELECT part.value FROM documents d, json_tree(d.blocks) part
      WHERE d.workspace_id = ?1 AND d.id IN (SELECT id FROM texts) AND part.key = 'drawingId')
  SELECT DISTINCT n.job_id AS id FROM json_each(?3) t CROSS JOIN things
  JOIN ai_changes n ON n.workspace_id = ?1 AND n.table_name = t.value AND n.record_id = things.id`;

async function findJobsAbout(db: D1Database, record: Id): Promise<Id[]> {
  const workspaceId = await db.prepare(`SELECT ${CURRENT_WORKSPACE} AS id`).first<Id>('id');
  const { results } = await db
    .prepare(JOBS_ABOUT)
    .bind(workspaceId, record, JSON.stringify([...TABLE_NAMES, 'settings']))
    .all<{ id: Id }>();
  return results.map(({ id }) => id);
}

export interface JobFilter {
  actor?: string | undefined;
  record?: Id | undefined;
}

/** The one to which something has happened last comes first. A job in which nothing was changed is none; of an old one, only the notes are gone. */
export async function listJobs(
  db: D1Database,
  { limit, offset }: PageRequest,
  { actor, record }: JobFilter = {},
): Promise<AiJobPage> {
  const isMeant = allOf([
    {
      sql: `j.changed_at < ? OR EXISTS (SELECT 1 FROM ai_changes n INDEXED BY ai_changes_by_job
        WHERE n.workspace_id = j.workspace_id AND n.job_id = j.id)`,
      values: [new Date(Date.now() - NOTES_KEPT_FOR).toISOString()],
    },
    ...(actor === undefined
      ? []
      : [{ sql: '? IN (j.actor, j.undone_by, j.brought_back_by)', values: [actor] }]),
    ...(record === undefined ? [] : [isOneOf('j.id', await findJobsAbout(db, record))]),
  ]);
  const [counted, jobs] = (await db.batch([
    db
      .prepare(
        `SELECT count(*) AS total FROM ai_jobs j WHERE j.workspace_id = ${CURRENT_WORKSPACE} AND ${isMeant.sql}`,
      )
      .bind(...isMeant.values),
    db
      .prepare(`${JOBS} AND ${isMeant.sql} ORDER BY ${LATEST_OF_JOB} DESC, j.id LIMIT ? OFFSET ?`)
      .bind(...isMeant.values, limit, offset),
  ])) as unknown as [D1Result<{ total: number }>, D1Result<JobRow>];
  return toPage(await describeJobs(db, jobs.results), counted.results[0]?.total ?? 0, offset);
}

/** One of them, also when nothing was changed yet. */
export async function readJob(db: D1Database, id: Id): Promise<{ job: AiJob; workspaceId: Id }> {
  const row = await db.prepare(`${JOBS} AND j.id = ?1`).bind(id).first<JobRow>();
  if (!row) throw noSuchJob(id);
  const [job] = await describeJobs(db, [row]);
  return { job: job!, workspaceId: row.workspace_id };
}

async function describeJobs(db: D1Database, jobs: readonly JobRow[]): Promise<AiJob[]> {
  if (jobs.length === 0) return [];
  const workspaceId = jobs[0]!.workspace_id;
  const { results } = await db
    .prepare(
      `SELECT job, "table", did, count(*) AS number, max(open) AS open, max(done) AS done, sum(stays) AS stays,
         json_group_array(json_array(place, id)) FILTER (WHERE place <= ${THINGS_READ}) AS first
       FROM (SELECT t.*, row_number() OVER (PARTITION BY t.job ORDER BY t.did IS NULL, ${RANK}, t.first, t.id) AS place
             FROM (${THINGS}) t)
       GROUP BY job, "table", did`,
    )
    .bind(workspaceId, JSON.stringify(jobs.map(({ id }) => id)))
    .all<GroupRow>();
  const groupsOf = Map.groupBy(results, ({ job }) => job);
  const firstOf = new Map(jobs.map(({ id }) => [id, inOrder(groupsOf.get(id) ?? [])]));
  const nameOf = await nameThings(db, workspaceId, [...firstOf.values()].flat());
  return jobs.map((job) => {
    const groups = groupsOf.get(job.id) ?? [];
    const has = (state: 'open' | 'done') => groups.some((group) => group[state] === 1);
    const stayCount = groups.reduce((sum, { stays }) => sum + stays, 0);
    const things = firstOf.get(job.id)!.map(nameOf);
    const isNamed = ({ type, id }: { type: ActivityType; id: Id }) =>
      things.some((thing) => thing.type === type && thing.id === id);
    return {
      id: job.id,
      actor: job.actor,
      title: job.title,
      startedAt: job.started_at,
      changedAt: job.changed_at,
      undoneAt: job.undone_at,
      undoneBy: job.undone_by,
      broughtBackAt: job.brought_back_at,
      broughtBackBy: job.brought_back_by,
      state: stateOf(job, has('open'), has('done'), stayCount > 0),
      canUndo: has('open') || stayCount > 0,
      canBringBack: job.undoings > 0,
      created: countOf(groups, 'created'),
      changed: countOf(groups, 'changed'),
      deleted: countOf(groups, 'deleted'),
      stayCount,
      things: things.filter(({ of }) => !of || !isNamed(of)).slice(0, THINGS_SHOWN),
    };
  });
}

/** The things that a job names, the most important first. */
const inOrder = (groups: readonly GroupRow[]): Ref[] =>
  groups
    .filter(({ did }) => did !== null)
    .flatMap(({ table, first }) =>
      (JSON.parse(first) as [number, Id][]).map(([place, id]) => ({ place, table, id })),
    )
    .toSorted((a, b) => a.place - b.place);

const countOf = (groups: readonly GroupRow[], wanted: Did): Partial<Record<ActivityType, number>> =>
  Object.fromEntries(
    groups.flatMap(({ table, did, number }) => (did === wanted ? [[typeOf(table), number]] : [])),
  );

function stateOf(
  { undone_at: undoneAt, undoings }: JobRow,
  isOpen: boolean,
  isDone: boolean,
  hasStayed: boolean,
): AiJob['state'] {
  // A large job is undone and brought back in several requests, and the last one may not have come.
  if (hasStayed || (isOpen && (isDone || undoings > 0))) return 'partly_undone';
  // Without notes it is too old to know more.
  return isDone || (!isOpen && undoneAt) ? 'undone' : 'done';
}
