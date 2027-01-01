import {
  FALLBACK_RELATIONSHIP_TYPE_ID,
  type Id,
  type Question,
  type Relationship,
} from '../entities';
import { summarizeResults } from '../operations/practice-results';
import { summarizeReviews, takeBackCorrection } from '../operations/questions';
import { isSameConnection } from '../operations/relationships';
import { afterDeletion, fitRestored, listsOf, type ParentOf } from '../operations/restoring';
import { indexBy } from '../queries/indexes';
import { contentFieldsOf, idsIn } from '../references';
import { isSame } from '../same';
import type { CollectionName, Collections, EntityChange, Tx } from '../transaction';
import { neededOf, removeCreated, workedOnSince, type RecordRef, type Use } from './created';
import { applyListChange, listsIn } from './fields';
import { missingOwnersOf } from './owners';
import { takeBackFields, workedOnFields } from './record';

/** Why something is still as the job has left it. */
export interface Stay {
  /** Somebody else has changed it since, something that stays needs it, or it is gone, or what it belongs to. */
  because: 'changed' | 'needed' | 'deleted';
  fields?: string[];
  by?: RecordRef;
}

/** What a job has done to a record until somebody else has changed it. `only` is what an earlier attempt has left. */
export type JobNote = EntityChange & { only?: readonly string[] };

export interface JobChanges {
  /** The latest first. What was created and nobody has touched since needs none. */
  notes: readonly JobNote[];
  /** What it has done to things whose turn is not now, but that are there again and may get back what belonged to them. */
  incomplete: readonly JobNote[];
  /** Everything that it has created and that still exists. */
  created: readonly RecordRef[];
  /** The boards that it has created, also those that are gone. Arranging something on them is no work of its own. */
  newBoards: ReadonlySet<Id>;
  /** What it has deleted, also what is back already. */
  deleted: ReadonlySet<Id>;
  /** Created things in whose text or drawing somebody else has worked. */
  rewritten: ReadonlySet<Id>;
  /** What needs something created: records that are not in `tx`, and the owners of texts that mention it, also of those that return. */
  uses: readonly Use[];
  /** Other things that it has created, whose turn comes later. */
  undecided: ReadonlySet<Id>;
  /** What topics were in that are deleted by now. */
  parentOf?: ParentOf;
}

type Lookup = Pick<Tx, 'get'>;
type Stays = Map<RecordRef, Stay>;

/**
 * Takes back what a job has done, although others have worked on since. What it has changed is as it was before, what it has
 * deleted is there again, and what it has created is deleted. Whatever somebody else has done since stays, with everything
 * that this needs. `now` is how everything is before that.
 *
 * Returns what stays and why, for the very notes and created things that were given, the created things that go, because `tx`
 * does not have to know all of them, and those of which only a later turn can say it.
 */
export function takeBackJob(
  tx: Tx,
  now: Lookup,
  {
    notes,
    incomplete,
    created,
    newBoards,
    deleted,
    rewritten,
    uses,
    undecided,
    parentOf,
  }: JobChanges,
): { stays: ReadonlyMap<RecordRef, Stay>; going: RecordRef[]; unclear: RecordRef[] } {
  const stays: Stays = new Map();
  const existing = new Map(created.map((ref) => [ref.id, ref]));
  const isNew = new Set(existing.keys());
  const workedOn = new Set<Id>();

  for (const { collection, id } of created) {
    if (!rewritten.has(id)) continue;
    workedOn.add(id);
    stays.set(existing.get(id)!, { because: 'changed', fields: contentFieldsOf(collection) });
  }
  const deletedSince = new Set<Id>();
  for (const [id, history] of indexBy(notes, (note) => [note.id])) {
    const isThere = now.get(history[0]!.collection, id) !== undefined;
    if (history[0]!.after && !isThere) deletedSince.add(id);
    const creation = history.at(-1)!;
    if (creation.before) continue;
    isNew.add(id);
    const fields = workedOnSince(now, history, newBoards, deleted, parentOf);
    if (!fields) continue;
    workedOn.add(id);
    const ref = existing.get(id) ?? creation;
    const all = new Set([...fields, ...(stays.get(ref)?.fields ?? [])]);
    stays.set(ref, { because: 'changed', fields: [...all] });
  }

  // What was created and goes is not taken back one by one, and what somebody has deleted at last does not return.
  const changes = notes.filter(
    ({ id, after }) => (!isNew.has(id) || workedOn.has(id)) && !(deletedSince.has(id) && !after),
  );
  const ratings = takeBackChanges(tx, changes, stays);
  keepConnections(tx, now, changes, (id) => isNew.has(id) && !workedOn.has(id), stays);

  leaveOut(tx, changes, stays);

  const lost = new Set(
    notes.flatMap(({ collection, id, before, after }) =>
      before && !after && !tx.get(collection, id) ? id : [],
    ),
  );
  const found = uses.filter(({ by }) => !lost.has(by.id));
  const ids = new Set(existing.keys());
  const { needed, unclear } = neededOf(tx, ids, workedOn, found, undecided);
  for (const [id, by] of needed) stays.set(existing.get(id)!, { because: 'needed', by });
  // Practice stays as long as its question does, which has numbers about it.
  const isUnclear = ({ collection, id }: RecordRef): boolean => {
    if (unclear.has(id)) return true;
    if (collection === 'practiceResults') {
      return unclear.has(tx.get(collection, id)?.conceptId ?? '');
    }
    const isPractice = collection === 'questionReviews' || collection === 'attempts';
    return isPractice && unclear.has(tx.get(collection, id)?.questionId ?? '');
  };
  const [later, going] = [true, false].map((isLater) =>
    created.filter((ref) => !stays.has(ref) && isUnclear(ref) === isLater),
  ) as [RecordRef[], RecordRef[]];
  removeCreated(tx, going);

  completeLists(tx, now, [...changes, ...incomplete]);
  // Of two that say the same, the one returns that was there last.
  fitRestored(tx, now, changes.toReversed());
  for (const note of changes) {
    const isThere = tx.get(note.collection, note.id) !== undefined;
    // It has not returned, because there is another one in its place.
    if (stays.get(note)?.because === 'changed' && !isThere) stays.set(note, { because: 'deleted' });
    // The job has put it back after somebody else had deleted it, and there is work of others in it since.
    if (!note.before && !isNew.has(note.id) && isThere) stays.set(note, { because: 'changed' });
  }
  findLostLabels(tx, changes, stays);
  for (const { collection, id, before, after } of changes) {
    if (collection !== 'questions' || !before || !after) continue;
    if (before.lastReviewedAt !== after.lastReviewedAt) summarizeReviews(tx, id);
  }
  summarizeResults(tx, [
    ...new Set(
      changes.flatMap(({ collection, before, after }) =>
        collection === 'practiceResults' ? (before ?? after)!.conceptId : [],
      ),
    ),
  ]);
  for (const [id, { confidence }] of ratings) {
    if (tx.get('questions', id)?.confidence !== confidence)
      tx.update('questions', id, { confidence });
  }
  return { stays, going, unclear: later };
}

type Rating = Pick<Question, 'confidence' | 'lastReviewedAt'>;
const ratingOf = ({ confidence, lastReviewedAt }: Rating): Rating => ({
  confidence,
  lastReviewedAt,
});

/**
 * Takes back what has become of records that were there before. Returns the confidence that questions had, for those whose
 * confidence comes from the job and not from a later review.
 */
function takeBackChanges(tx: Tx, notes: readonly JobNote[], stays: Stays): ReadonlyMap<Id, Rating> {
  const ratings = new Map<Id, Rating>();
  const repeated = findRepeated(notes);
  const originals = new Map(notes.map((note) => [note.id, note.before]));
  for (const note of notes) {
    const { collection, id, before, after } = note;
    if (!before) continue;
    const current = tx.get(collection, id);
    if (!after) {
      if (!current && !repeated.has(note)) tx.put(collection, before);
      const earlier = [before, originals.get(id) ?? []].flat();
      const fields = current ? restoredOtherwise(note, current, earlier) : [];
      if (fields.length > 0) stays.set(note, { because: 'changed', fields });
      continue;
    }
    if (!current) {
      if (workedOnFields(before, after).length > 0) stays.set(note, { because: 'deleted' });
      continue;
    }
    const { patch, stayed } = takeBackFields(
      collection,
      { ...note, before, after },
      current,
      listsIn(tx),
    );
    if (Object.keys(patch).length > 0) tx.update(collection, id, patch);
    if (!takeBackRating(tx, note, ratings)) stayed.push('confidence');
    if (stayed.length > 0) stays.set(note, { because: 'changed', fields: stayed });
  }
  return ratings;
}

/**
 * Something that the job has deleted is there again, because somebody else has put it back. The job can have changed it
 * before that, and others since: these are the fields that are not as they were in `earlier`. Links are left out, because
 * some of them may still return, and so is a confidence, because it comes from practice.
 */
function restoredOtherwise(
  { collection }: JobNote,
  current: Collections[CollectionName],
  earlier: readonly Collections[CollectionName][],
): string[] {
  const [found, ...had] = [current, ...earlier].map((it) =>
    afterDeletion(collection, it, () => true),
  );
  const [first = [], ...others] = had.map((it) => workedOnFields(it, found!));
  return first.filter(
    (field) => field !== 'confidence' && others.every((fields) => fields.includes(field)),
  );
}

/** What the job had removed before somebody put it back, and the job removed that as well. Only the last one returns. */
function findRepeated(notes: readonly JobNote[]): ReadonlySet<JobNote> {
  const removed = indexBy(notes, ({ collection, before, after }) => {
    if (!before || after) return [];
    if (collection === 'boardNodes') return [`${before.boardId} ${before.conceptId}`];
    if (collection !== 'relationships') return [];
    return [[before.sourceId, before.targetId].toSorted().join(' ')];
  });
  const isRepeated = (note: JobNote, later: JobNote) =>
    note.collection !== 'relationships' ||
    later.collection !== 'relationships' ||
    isSameConnection(note.before!, later.before!);
  return new Set(
    [...removed.values()].flatMap((same) =>
      same.filter((note, index) => same.slice(0, index).some((later) => isRepeated(note, later))),
    ),
  );
}

/** Returns false when somebody has set another confidence since. A later review is no reason to tell: it is the new one. */
function takeBackRating(tx: Tx, note: JobNote, ratings: Map<Id, Rating>): boolean {
  if (note.only && !note.only.includes('confidence')) return true;
  if (note.collection === 'questionReviews' && note.before && note.after) {
    const { before, after } = note;
    if (before.confidence === after.confidence) return true;
    takeBackCorrection(tx, before, after);
    return tx.get('questionReviews', note.id)?.confidence === before.confidence;
  }
  if (note.collection === 'questions' && note.before && note.after) {
    const [before, after] = [ratingOf(note.before), ratingOf(note.after)];
    const current = ratings.get(note.id) ?? ratingOf(tx.get('questions', note.id)!);
    if (isSame(current, after)) ratings.set(note.id, before);
    else if (before.lastReviewedAt === after.lastReviewedAt) {
      return before.confidence === after.confidence || current.confidence === before.confidence;
    }
  }
  return true;
}

const CONNECTION = ['sourceId', 'targetId', 'typeId', 'directed'] as const;

/**
 * A connection cannot connect again what it has connected before if one of the two concepts is gone, or if there is another
 * one that says the same. Then it stays as it is, because it has a label that somebody may have written.
 */
function keepConnections(
  tx: Tx,
  now: Lookup,
  notes: readonly JobNote[],
  isGoing: (id: Id) => boolean,
  stays: Stays,
): void {
  const connections = notes.filter(
    (it) => it.collection === 'relationships' && it.before && it.after,
  );
  for (const [id, history] of indexBy(connections, (note) => [note.id])) {
    const current = now.get('relationships', id);
    const restored = tx.get('relationships', id);
    if (!current || !restored) continue;
    const fields = CONNECTION.filter((field) => restored[field] !== current[field]);
    if (fields.length === 0) continue;
    // This is what has happened to the other connections of this kind.
    const isKindGone = !tx.get('relationshipTypes', restored.typeId);
    const next = isKindGone ? { ...restored, typeId: FALLBACK_RELATIONSHIP_TYPE_ID } : restored;
    const isGone = !tx.get('concepts', next.sourceId) || !tx.get('concepts', next.targetId);
    const saysTheSame = (other: Relationship) =>
      other.id !== id && isSameConnection(other, next) && !isGoing(other.id);
    if (!isGone && !tx.list('relationships').some(saysTheSame)) {
      tx.put('relationships', next);
      continue;
    }
    const { sourceId, targetId, typeId, directed } = current;
    tx.update('relationships', id, { sourceId, targetId, typeId, directed });
    leave(history, id, stays, { because: isGone ? 'deleted' : 'changed', fields });
  }
}

/** What has been deleted cannot return without what it belongs to. Then it needs nothing, either. */
function leaveOut(tx: Tx, notes: readonly JobNote[], stays: Stays): void {
  for (const { collection, id, before, after } of notes) {
    if (!before || after) continue;
    if (missingOwnersOf(tx, collection, before).length === 0) continue;
    tx.remove(collection, id);
    leave(notes, id, stays, { because: 'deleted' });
  }
}

/** What was deleted can have returned before other things that belong to it, and now they return. */
function completeLists(tx: Tx, now: Lookup, notes: readonly JobNote[]): void {
  const histories = indexBy(notes, ({ id }) => [id]);
  for (const note of notes) {
    const { collection, id, before, after } = note;
    const current = tx.get(collection, id);
    if (!before || after || !current || !now.get(collection, id)) continue;
    const history = histories.get(id)!;
    const earlier = history.slice(history.indexOf(note) + 1);
    for (const [field, target] of listsOf(collection)) {
      const has = idsIn(current, field);
      // Without what the job had done to it before it was deleted.
      const had = earlier.reduce(
        (list, it) =>
          it.before && it.after
            ? applyListChange(idsIn(it.after, field), idsIn(it.before, field), list)
            : list,
        idsIn(before, field),
      );
      const returns = (other: Id) => !now.get(target, other) && tx.get(target, other);
      if (!had.some(returns)) continue;
      const complete = [
        ...had.filter((other) => has.includes(other) || returns(other)),
        ...has.filter((other) => !had.includes(other)),
      ];
      tx.update(collection, id, { [field]: complete });
    }
  }
}

/** A connection does not return when there is one again that says the same. Its label can have been written by somebody. */
function findLostLabels(tx: Tx, notes: readonly JobNote[], stays: Stays): void {
  for (const note of notes) {
    const { collection, id, before, after } = note;
    if (collection !== 'relationships' || after || !(before?.label || before?.note)) continue;
    if (stays.has(note) || tx.get(collection, id)) continue;
    const other = tx.list(collection).find((it) => isSameConnection(it, before));
    const lost = (['label', 'note'] as const).filter(
      (field) => before[field] && other?.[field] !== before[field],
    );
    if (lost.length === 0) continue;
    leave(notes, id, stays, { because: 'changed' });
    stays.set(note, { because: 'changed', fields: lost });
  }
}

/** All that was done to a record stays, so that nothing is missing when it returns later. */
function leave(notes: readonly JobNote[], id: Id, stays: Stays, stay: Stay): void {
  for (const note of notes) {
    if (note.id !== id) continue;
    const fields = [...new Set([...(stay.fields ?? []), ...(stays.get(note)?.fields ?? [])])];
    stays.set(note, fields.length > 0 ? { ...stay, fields } : stay);
  }
}
