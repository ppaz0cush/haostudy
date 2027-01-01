import type { Board, Id } from '../entities';
import { summarizeResults, takeBackCorrectedResult } from '../operations/practice-results';
import { isLatestReview, takeBackCorrection } from '../operations/questions';
import { fitRestored } from '../operations/restoring';
import { idsInUse } from '../queries/integrity';
import { isSame } from '../same';
import type { EntityChange, Tx } from '../transaction';
import { removeCreated } from './created';
import { listsIn, NO_DATES, revertedFields } from './fields';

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
 * `now` is how everything is before that. `isDrawnOn` says whether somebody has worked in the drawing of a new board, which is
 * not among the records.
 */
export function takeBackStep(
  tx: Tx,
  now: Pick<Tx, 'get'>,
  { changes, restoresDates = false }: ChangeSet,
  isDrawnOn: (board: Board) => boolean = () => false,
): void {
  if (isWorkedOnSince(tx, changes, isDrawnOn)) return;
  const created = changes.filter(({ before }) => !before);
  removeCreated(tx, created);
  const settled = new Set([...ratedBy(created), ...revertRatings(tx, changes)]);
  for (const { collection, id, before, after } of changes) {
    if (!before) continue;
    const current = tx.get(collection, id);
    if (!after) {
      if (!current) tx.put(collection, before);
    } else if (
      collection === 'practiceResults' &&
      (before.rating !== after.rating || before.practicedAt !== after.practicedAt)
    ) {
      takeBackCorrectedResult(tx, before, after);
    } else if (current && !settled.has(id)) {
      tx.update(
        collection,
        id,
        revertedFields(before, after, current, restoresDates, listsIn(now)),
      );
    }
  }
  fitRestored(tx, now, changes);
  summarizeResults(tx, practicedIn(changes));
}

/** The concepts whose results are others after this. */
const practicedIn = (changes: readonly EntityChange[]): Id[] => [
  ...new Set(
    changes.flatMap(({ collection, before, after }) =>
      collection === 'practiceResults' ? (before ?? after)!.conceptId : [],
    ),
  ),
];

/** The questions that lose a review with this step, and are up to date with that. */
function ratedBy(created: readonly EntityChange[]): Id[] {
  const createdIds = new Set(created.map(({ id }) => id));
  return created.flatMap(({ collection, after }) =>
    collection === 'questionReviews' && after && !createdIds.has(after.questionId)
      ? after.questionId
      : [],
  );
}

/** Returns the questions whose confidence comes from something else by now, like a review made since. */
function revertRatings(tx: Tx, changes: readonly EntityChange[]): ReadonlySet<Id> {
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
const NOT_EDITED = { ...NO_DATES, previousConfidence: null, previousRating: null };

/** Whether the user can see a difference. New dates alone are none, unless they were set by hand. */
export function hasEffect({ changes, restoresDates }: ChangeSet): boolean {
  const ignored = restoresDates ? { datesSetAt: null } : NO_DATES;
  return changes.some(
    ({ before, after }) =>
      !before || !after || !isSame({ ...before, ...ignored }, { ...after, ...ignored }),
  );
}

/** Whether removing what this step created would destroy work that is not part of it. */
function isWorkedOnSince(
  tx: Tx,
  changes: readonly EntityChange[],
  isDrawnOn: (board: Board) => boolean,
): boolean {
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
    const isDrawing = collection === 'boards' && isDrawnOn(after);
    return isEdited || isDrawing || usedElsewhere.has(id);
  });
}
