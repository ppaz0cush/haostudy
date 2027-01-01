import type { ActivityStay, ActivityThing, AiJob, UndoProgress } from '@/contract';
import type { Id } from '@/domain';
import { readJob } from './list';
import { keyOf, nameThings, type Ref } from './names';
import type { Remainder } from './outline';
import type { Progress } from './undo';

/** So many of the blocks and names are enough to find the place. */
const EXCERPTS = 3;
/** One answer explains so many of the things that stay. */
const EXPLAINED = 100;

/**
 * What has stayed of one thing. There can be a reason in each of the notes about it, and the first is named, but rather what
 * is still there than what was deleted. A job is only named when it is the same in all of them.
 */
export function mergeStays(stays: readonly Remainder[]): Remainder | null {
  const first = stays.find(({ because }) => because !== 'deleted') ?? stays[0];
  if (!first) return null;
  const all = (list: (stay: Remainder) => string[] | undefined) => [
    ...new Set(stays.flatMap((stay) => list(stay) ?? [])),
  ];
  const { job, ...reason } = first;
  return {
    ...reason,
    ...(job && stays.every((stay) => stay.job === job) && { job }),
    fields: all(({ fields }) => fields),
    blocks: all(({ blocks }) => blocks),
    excerpts: all(({ excerpts }) => excerpts).slice(0, EXCERPTS),
  };
}

/** What has to be named to explain it. */
export const refsOf = ({ by }: Remainder): Ref[] =>
  by ? [{ table: by.collection, id: by.id }] : [];

type NamedJob = Pick<AiJob, 'id' | 'actor' | 'title'>;

/** Says why things stay, with the names of what needs them and of the jobs that have changed them. */
export async function explainStays(
  db: D1Database,
  workspaceId: Id,
  stays: readonly Remainder[],
  nameOf: (ref: Ref) => ActivityThing,
): Promise<(stay: Remainder) => ActivityStay> {
  const ids = [...new Set(stays.flatMap(({ job }) => job ?? []))];
  const jobs = new Map<Id, NamedJob>();
  if (ids.length > 0) {
    const { results } = await db
      .prepare(
        `SELECT j.id, j.actor, j.title FROM json_each(?2) i
         CROSS JOIN ai_jobs j ON j.workspace_id = ?1 AND j.id = i.value`,
      )
      .bind(workspaceId, JSON.stringify(ids))
      .all<NamedJob>();
    for (const job of results) jobs.set(job.id, job);
  }
  return (stay) => {
    const [needing] = refsOf(stay);
    return {
      because: stay.because,
      fields: stay.fields ?? [],
      blockIds: stay.blocks ?? [],
      excerpts: stay.excerpts ?? [],
      neededBy: needing ? nameOf(needing) : null,
      job: (stay.job && jobs.get(stay.job)) || null,
    };
  };
}

/** The answer to somebody who has undone a job or brought it back. */
export async function describeProgress(
  db: D1Database,
  jobId: Id,
  { left, changed, stays, numbered }: Progress,
): Promise<UndoProgress> {
  const { job, workspaceId } = await readJob(db, jobId);
  const things = [...Map.groupBy(stays, ([note]) => keyOf(note)).values()].map((found) => ({
    ref: found[0]![0],
    stay: mergeStays(found.map(([, stay]) => stay))!,
  }));
  const shown = things.slice(0, EXPLAINED);
  const refs = shown.flatMap(({ ref, stay }) => [ref, ...refsOf(stay)]);
  const nameOf = await nameThings(db, workspaceId, refs);
  const explain = await explainStays(
    db,
    workspaceId,
    shown.map(({ stay }) => stay),
    nameOf,
  );
  return {
    left,
    changed,
    stays: shown.map(({ ref, stay }) => ({ ...nameOf(ref), stays: explain(stay) })),
    stayCount: things.length,
    renamed: numbered,
    job,
  };
}
