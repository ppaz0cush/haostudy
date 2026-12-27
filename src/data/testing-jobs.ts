import {
  ensureFallbackRelationshipType,
  isSame,
  nextPortion,
  takeBackJob,
  type CollectionName,
  type Collections,
  type Id,
  type JobNote,
  type RecordRef,
  type Stay,
  type Tx,
  type Use,
} from '@/domain';
import {
  applyEntityChanges,
  createRecordingTx,
  replaceEntities,
  useEntities,
} from './entity-store';
import { emptySnapshot } from './snapshot';

export const state = () => useEntities.getState();
export const get = <K extends CollectionName>(collection: K, id: Id): Collections[K] =>
  (state()[collection] as ReadonlyMap<Id, Collections[K]>).get(id)!;
export const has = (collection: CollectionName, id: Id) => state()[collection].has(id);

let notes: (JobNote & { job: string })[] = [];
export const notesOf = (job = 'job') => notes.filter((note) => note.job === job);
export const forgetJobs = () => void (notes = []);

function apply<T>(work: (tx: Tx) => T) {
  const tx = createRecordingTx();
  const result = work(tx);
  const changes = tx.changes();
  applyEntityChanges(changes);
  return { result, changes };
}
/** The user does something. */
export const he = <T>(work: (tx: Tx) => T): T => apply(work).result;
/** An AI does something, which is noted as the server does it. */
export function ai<T>(work: (tx: Tx) => T, job = 'job'): T {
  const { result, changes } = apply(work);
  for (const change of changes) {
    const latest = notes.findLast(({ id }) => id === change.id);
    if (latest?.job === job && isSame(latest.after, change.before)) {
      Object.assign(latest, { after: change.after });
    } else notes.push({ ...change, job });
  }
  return result;
}

const nameOf = ({ collection, id }: RecordRef): string => {
  const record = get(collection, id) as unknown as Record<string, string> | undefined;
  if (!record) return 'something deleted';
  if (collection === 'relationships') {
    const [from, to] = [record.sourceId!, record.targetId!].map((it) => get('concepts', it).title);
    return `${from} → ${to}`;
  }
  if (collection === 'boardNodes') {
    return `${get('concepts', record.conceptId!).title} on ${get('boards', record.boardId!).name}`;
  }
  return record.title ?? record.name ?? collection;
};

interface Others {
  rewritten?: Id[];
  mentions?: Use[];
  /** How much goes back at once. */
  limit?: number;
}

/** Takes a job back, which is noted like another job. Returns what stays, and why. */
export function takeBack(job = 'job', { rewritten, mentions, limit = Infinity }: Others = {}) {
  const stays = new Map<RecordRef, Stay>();
  const histories = [...Map.groupBy(notesOf(job).toReversed(), ({ id }) => id).values()];
  let left = histories.map((history) => ({ ...describe(history), history }));
  // What undoing has restored was there before the job, so arranging it is work like any other.
  const isNewBoard = ({ isCreated, table }: Noted) =>
    isCreated && table === 'boards' && !job.endsWith('/undo');
  const newBoards = new Set(left.filter(isNewBoard).map(({ id }) => id));
  const deletions = histories.flat().filter(({ before, after }) => before && !after);
  while (left.length > 0) {
    const { portion, left: later } = nextPortion(left, limit);
    left = later;
    const isCreation = ({ isCreated, table, id }: Noted) => isCreated && has(table, id);
    const isUntouched = (it: Noted) =>
      isCreation(it) && it.history.length === 1 && get(it.table, it.id) === it.history[0]!.after;
    // Topics return before their fundamental concepts, and somebody can have restored something else.
    const returned = histories.filter(
      (it) =>
        !it[0]!.after &&
        has(it[0]!.collection, it[0]!.id) &&
        (it[0]!.collection === 'topics' || later.some(({ history }) => history === it)),
    );
    const now = createRecordingTx();
    const result = ai(
      (tx) =>
        takeBackJob(tx, now, {
          notes: [
            ...portion.flatMap((it) => (isUntouched(it) ? [] : it.history)),
            ...returned.filter((it) => !portion.some(({ history }) => history === it)).flat(),
          ],
          created: portion
            .filter(isCreation)
            .map(({ table, id }): RecordRef => ({ collection: table, id })),
          newBoards,
          deleted: new Set(deletions.map(({ id }) => id)),
          rewritten: new Set(rewritten),
          uses: mentions ?? [],
        }),
      `${job}/undo`,
    );
    for (const [ref, stay] of result.stays) stays.set(ref, stay);
  }
  return stays;
}

type Noted = ReturnType<typeof describe> & { history: JobNote[] };

function describe(history: readonly JobNote[]) {
  const { collection, id, after } = history[0]!;
  const { before } = history.at(-1)!;
  const record: Record<string, unknown> = { ...before, ...after };
  return {
    table: collection,
    id,
    isCreated: !before,
    isDeleted: !after,
    questionId: record.questionId as Id | undefined,
    cost: 1,
  };
}

/** Does the same, and says it in words like "Kafka: needed by Java → Kafka". */
export const undo = (...job: Parameters<typeof takeBack>): string[] =>
  [...takeBack(...job)].map(([ref, { because, fields = [], by }]) =>
    [`${nameOf(ref)}:`, because, ...fields, ...(by ? [`by ${nameOf(by)}`] : [])].join(' '),
  );

/** An empty app in which nothing has been done yet. */
export function startWorking(): void {
  forgetJobs();
  replaceEntities(emptySnapshot().collections);
  he(ensureFallbackRelationshipType);
}
