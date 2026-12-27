import {
  ensureFallbackRelationshipType,
  isSame,
  takeBackJob,
  type CollectionName,
  type Collections,
  type Id,
  type JobNote,
  type RecordRef,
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

/** Takes a job back, which is noted like another job. Returns what stays, and why. */
export function takeBack(job = 'job', others: { rewritten?: Id[]; mentions?: Use[] } = {}) {
  const all = notesOf(job);
  const created = all
    .filter((note, index) => !note.before && all.findIndex(({ id }) => id === note.id) === index)
    .filter(({ collection, id }) => has(collection, id));
  const isTouched = ({ id, collection, after }: JobNote) =>
    get(collection, id) !== after || all.filter((note) => note.id === id).length > 1;
  const now = createRecordingTx();
  return ai(
    (tx) =>
      takeBackJob(tx, now, {
        notes: all.filter((note) => !created.includes(note) || isTouched(note)).toReversed(),
        created: created.map(({ collection, id }) => ({ collection, id })),
        rewritten: new Set(others.rewritten),
        uses: others.mentions ?? [],
      }).stays,
    `${job}/undo`,
  );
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
