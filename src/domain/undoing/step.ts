import type { Id } from '../entities';
import { summarizeResults, takeBackCorrectedResult } from '../operations/practice-results';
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
  /**
   * What these changes have created was there before, and had only been deleted. So what leads to it did that before as well, and is no reason to keep it when it is deleted again: a
   * deletion leaves values, links and nodes as they are.
   */
  bringsBack?: boolean;
  /** Nobody else has ever seen these changes, so what comes back has its name as before, and somebody else gives way. */
  keepsNames?: boolean;
}

/**
 * Reverses a step on top of the current state instead of restoring old snapshots:
 * - edits: only fields that still hold the value from this step go back, so later edits survive;
 * - deletions: the record returns, as far as it fits to what has changed since;
 * - creations: the records are removed, unless one of them has been changed or used since. Then the
 *   whole step stays, because the rest belongs to it, like the table views in a new folder.
 *
 * `now` is how everything is before that.
 */
export function takeBackStep(
  tx: Tx,
  now: Pick<Tx, 'get'>,
  { changes, restoresDates = false, bringsBack = false, keepsNames = false }: ChangeSet,
): void {
  if (isWorkedOnSince(tx, changes, bringsBack)) return;
  const created = changes.filter(({ before }) => !before);
  removeCreated(tx, created);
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
    } else if (current) {
      tx.update(
        collection,
        id,
        revertedFields(before, after, current, restoresDates, listsIn(now)),
      );
    }
  }
  fitRestored(tx, now, changes, { keepsNames });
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

/** Changes without an edit: undoing a later one sets a new date, and the result before it can go. */
const NOT_EDITED = { ...NO_DATES, previousRating: null };

/** Whether the user can see a difference. New dates alone are none, unless they were set by hand. */
export function hasEffect({ changes, restoresDates }: ChangeSet): boolean {
  const ignored = restoresDates ? { datesSetAt: null } : NO_DATES;
  return changes.some(
    ({ before, after }) =>
      !before || !after || !isSame({ ...before, ...ignored }, { ...after, ...ignored }),
  );
}

/** Whether removing what this step created would destroy work that is not part of it. */
function isWorkedOnSince(tx: Tx, changes: readonly EntityChange[], bringsBack: boolean): boolean {
  const created = changes.filter(({ before }) => !before);
  if (created.length === 0) return false;
  const usedElsewhere = idsInUse(tx, new Set(changes.map(({ id }) => id)), !bringsBack);
  return created.some(({ collection, id, after }) => {
    if (!after) return false;
    const current = tx.get(collection, id);
    // What is gone needs no protection.
    if (!current) return false;
    const isEdited = !isSame({ ...current, ...NOT_EDITED }, { ...after, ...NOT_EDITED });
    return isEdited || usedElsewhere.has(id);
  });
}
