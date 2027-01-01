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
  type Topic,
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

/** `isOver` when somebody else has deleted it once more, after putting back what the job had deleted. */
let notes: (JobNote & { job: string; isOver?: boolean })[] = [];
export const notesOf = (job = 'job') => notes.filter((note) => note.job === job);
export const forgetJobs = () => void (notes = []);

/** Does something, and everything is as before again. */
export function tryOut<T>(work: () => T): T {
  const [had, noted] = [state(), notes.map((note) => ({ ...note }))];
  const result = work();
  useEntities.setState(had);
  notes = noted;
  return result;
}

function apply<T>(work: (tx: Tx) => T) {
  const tx = createRecordingTx();
  const result = work(tx);
  const changes = tx.changes();
  applyEntityChanges(changes);
  return { result, changes };
}
const latestNoteOf = (id: Id) => notes.findLast((note) => note.id === id);
/** The user does something. */
export function he<T>(work: (tx: Tx) => T): T {
  const { result, changes } = apply(work);
  for (const { id, after } of changes)
    if (!after) Object.assign(latestNoteOf(id) ?? {}, { isOver: true });
  return result;
}
/** An AI does something, which is noted as the server does it. */
export function ai<T>(work: (tx: Tx) => T, job = 'job'): T {
  const { result, changes } = apply(work);
  for (const change of changes) {
    const latest = latestNoteOf(change.id);
    const isUntouched =
      latest && isSame(latest.after, change.before) && (latest.after || !latest.isOver);
    if (latest?.job === job && isUntouched) {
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
  /** Things in whose text somebody else has worked. */
  rewritten?: readonly Id[];
  /** By texts that somebody has written since. */
  mentions?: readonly Use[];
  /** How much goes back at once. */
  limit?: number;
}

/** Takes a job back, which is noted like another job. Returns what stays, and why. */
export function takeBack(
  job = 'job',
  { rewritten = [], mentions = [], limit = Infinity }: Others = {},
) {
  const stays = new Map<RecordRef, Stay>();
  const histories = [...Map.groupBy(notesOf(job).toReversed(), ({ id }) => id).values()];
  let left = histories.map((history): Noted => ({ ...describe(history), history }));
  // What undoing has restored was there before the job, so arranging it is work like any other.
  const isNewBoard = ({ isCreated, table }: Noted) =>
    isCreated && table === 'boards' && !job.endsWith('/undo');
  const isNew = new Set(left.flatMap(({ isCreated, id }) => (isCreated ? id : [])));
  const newBoards = new Set(left.filter(isNewBoard).map(({ id }) => id));
  const deletions = histories.flat().filter(({ before, after }) => before && !after);
  const isCreation = ({ isCreated, table, id }: Noted) => isCreated && has(table, id);
  let size = limit;
  while (left.length > 0) {
    const { portion, left: later } = nextPortion(left, size);
    const isUntouched = (it: Noted) =>
      isCreation(it) && it.history.length === 1 && get(it.table, it.id) === it.history[0]!.after;
    // Topics return before their fundamental concepts, and somebody can have restored something else.
    const incomplete = histories.filter((history) => {
      const { collection, id } = history[0]!;
      return (
        has(collection, id) &&
        !portion.some((it) => it.id === id) &&
        (collection === 'topics' || later.some((it) => it.id === id)) &&
        history.some(({ before, after }) => before && !after)
      );
    });
    const created = new Map(
      portion
        .filter(isCreation)
        .map(({ table, id }): [Id, RecordRef] => [id, { collection: table, id }]),
    );
    const now = createRecordingTx();
    const result = ai(
      (tx) =>
        takeBackJob(tx, now, {
          notes: portion.flatMap((it) => (isUntouched(it) ? [] : it.history)),
          incomplete: incomplete.flat(),
          created: [...created.values()],
          newBoards,
          deleted: new Set(deletions.map(({ id }) => id)),
          rewritten: new Set(rewritten),
          // What the job has written itself in something new is no reason to keep what it mentions.
          uses: mentions.filter(
            ({ of, by }) =>
              created.has(of) &&
              has(by.collection, by.id) &&
              (!isNew.has(by.id) || rewritten.includes(by.id)),
          ),
          undecided: new Set(later.filter(isCreation).map(({ id }) => id)),
        }),
      `${job}/undo`,
    );
    for (const [ref, stay] of result.stays) {
      if (portion.some(({ id }) => id === ref.id)) stays.set(ref, stay);
    }
    const again = new Set([...later.map(({ id }) => id), ...result.unclear.map(({ id }) => id)]);
    left = left.filter(({ id }) => again.has(id));
    size = portion.every(({ id }) => again.has(id)) ? Infinity : limit;
  }
  return stays;
}

type Noted = ReturnType<typeof describe> & { history: JobNote[] };

function describe(history: readonly JobNote[]) {
  const { collection, id, after } = history[0]!;
  const states = history.flatMap((note) => [note.after ?? [], note.before ?? []]).flat();
  return {
    table: collection,
    id,
    isCreated: !history.at(-1)!.before,
    isDeleted: !after,
    questionId: states.flatMap((it) => ('questionId' in it ? it.questionId : []))[0],
    fundamentalConceptIds: states.flatMap(
      (it) => (it as Partial<Topic>).fundamentalConceptIds ?? [],
    ),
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
