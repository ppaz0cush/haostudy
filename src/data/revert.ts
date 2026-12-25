import {
  deleteRelationships,
  fitRestored,
  idsInUse,
  isLatestReview,
  nowIso,
  removeReview,
  takeBackCorrection,
  type CollectionName,
  type Collections,
  type Id,
} from '@/domain';
import { createRecordingTx, type EntityChange, type RecordingTx } from './entity-store';
import { isSame } from './merge';

export interface ChangeSet {
  changes: readonly EntityChange[];
  /** The dates are what the user changed. Undoing anything else is a modification of its own. */
  restoresDates?: boolean;
}

/**
 * Reverses a step on top of the current state instead of restoring old snapshots:
 * - edits: only fields that still hold the value from this step go back, so later edits survive. A question keeps
 *   the confidence that a later review has given it;
 * - deletions: the record returns, as far as it fits to what has changed since;
 * - creations: the records are removed, unless one of them has been changed or used since. Then the
 *   whole step stays, because the rest belongs to it, like the concepts on a new board.
 *
 * Returns the changes that do this. There are none when nothing can be taken back.
 */
export function revert({ changes, restoresDates = false }: ChangeSet): EntityChange[] {
  const tx = createRecordingTx();
  if (isWorkedOnSince(tx, changes)) return [];
  const settled = new Set([...removeCreated(tx, changes), ...revertRatings(tx, changes)]);
  for (const { collection, id, before, after } of changes) {
    if (!before) continue;
    const current = tx.get(collection, id);
    if (!after) {
      if (!current) tx.put(collection, before);
    } else if (current && !settled.has(id)) {
      tx.update(collection, id, revertedFields(before, after, current, restoresDates));
    }
  }
  fitRestored(tx, createRecordingTx(), changes);
  const reverted = tx.changes();
  return hasEffect({ changes: reverted, restoresDates }) ? reverted : [];
}

/** Returns the questions that lost a review and are up to date with that. */
function removeCreated(tx: RecordingTx, changes: readonly EntityChange[]): ReadonlySet<Id> {
  const created = changes.filter(({ before }) => !before);
  const createdIds = new Set(created.map(({ id }) => id));
  const relationshipIds: Id[] = [];
  const questionIds = new Set<Id>();
  for (const { collection, id, after } of created) {
    if (collection === 'relationships') relationshipIds.push(id);
    else if (collection === 'questionReviews' && after && !createdIds.has(after.questionId)) {
      removeReview(tx, id);
      questionIds.add(after.questionId);
    } else tx.remove(collection, id);
  }
  deleteRelationships(tx, relationshipIds);
  return questionIds;
}

/** Returns the questions whose confidence comes from something else by now, like a review made since. */
function revertRatings(tx: RecordingTx, changes: readonly EntityChange[]): ReadonlySet<Id> {
  const questionIds = new Set<Id>();
  for (const { collection, id, before, after } of changes) {
    if (collection !== 'questionReviews' || !before) continue;
    const { questionId } = before;
    if (after) {
      const isCorrection = before.confidence !== after.confidence;
      if (isCorrection && !takeBackCorrection(tx, before, after)) questionIds.add(questionId);
    } else if (!tx.get(collection, id) && tx.get('questions', questionId)) {
      tx.put(collection, before);
      if (!isLatestReview(tx, before)) questionIds.add(questionId);
    }
  }
  return questionIds;
}

const NO_DATES = { createdAt: null, updatedAt: null, datesSetAt: null };

/** Changes without an edit: undoing a later one sets a new date, and the review before it can go. */
const NOT_EDITED = { ...NO_DATES, previousConfidence: null };

/** Whether the user can see a difference. New dates alone are none, unless they were set by hand. */
export function hasEffect({ changes, restoresDates }: ChangeSet): boolean {
  const ignored = restoresDates ? { datesSetAt: null } : NO_DATES;
  return changes.some(
    ({ before, after }) =>
      !before || !after || !isSame({ ...before, ...ignored }, { ...after, ...ignored }),
  );
}

/** Whether removing what this step created would destroy work that is not part of it. */
function isWorkedOnSince(tx: RecordingTx, changes: readonly EntityChange[]): boolean {
  const created = changes.filter(({ before }) => !before);
  if (created.length === 0) return false;
  const newIds = new Set(created.map(({ id }) => id));
  const usedElsewhere = idsInUse(tx, new Set(changes.map(({ id }) => id)));
  return created.some(({ collection, id, after }) => {
    if (!after) return false;
    const current = tx.get(collection, id);
    // What is gone needs no protection, except that a new board was changed by removing something.
    if (!current) return collection === 'boardNodes' && newIds.has(after.boardId);
    const isEdited = !isSame({ ...current, ...NOT_EDITED }, { ...after, ...NOT_EDITED });
    return isEdited || usedElsewhere.has(id);
  });
}

function revertedFields<T extends Collections[CollectionName]>(
  before: T,
  after: T,
  current: T,
  restoresDates: boolean,
): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof T>) {
    if (isSame(before[key], after[key])) continue;
    if (key === 'datesSetAt') Object.assign(patch, { datesSetAt: nowIso() });
    else if (key === 'updatedAt' && !restoresDates) Object.assign(patch, { updatedAt: nowIso() });
    else if (isSame(current[key], after[key])) patch[key] = before[key];
    else if (isIdList(before[key]) && isIdList(after[key]) && isIdList(current[key])) {
      patch[key] = revertedIds(before[key], after[key], current[key]) as T[keyof T];
    }
  }
  return patch;
}

const isIdList = (value: unknown): value is readonly Id[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** Takes back what was added and returns what was removed, keeping additions made since. */
const revertedIds = (before: readonly Id[], after: readonly Id[], current: readonly Id[]): Id[] => [
  ...current.filter((id) => before.includes(id) || !after.includes(id)),
  ...before.filter((id) => !after.includes(id) && !current.includes(id)),
];
