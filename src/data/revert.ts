import {
  deleteRelationships,
  fitRestored,
  idsInUse,
  isLatestReview,
  isSame,
  NO_DATES,
  removeReview,
  revertedFields,
  takeBackCorrection,
  type EntityChange,
  type Id,
} from '@/domain';
import { createRecordingTx, type RecordingTx } from './entity-store';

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
