import {
  canExist,
  isInUse,
  nowIso,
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
 * - edits: only fields that still hold the value from this step go back, so later edits survive;
 * - deletions: the record returns, unless something it points to is gone by now;
 * - creations: the records are removed, unless one of them has been changed or used since. Then the
 *   whole step stays, because the rest belongs to it, like the concepts on a new board.
 *
 * Returns the changes that do this. There are none when nothing can be taken back.
 */
export function revert({ changes, restoresDates = false }: ChangeSet): EntityChange[] {
  const tx = createRecordingTx();
  if (isWorkedOnSince(tx, changes)) return [];
  // Restore concepts and boards first, because other records refer to them.
  const parentsFirst = changes.toSorted((a, b) => rank(a.collection) - rank(b.collection));
  for (const { collection, id, before, after } of parentsFirst) {
    const current = tx.get(collection, id);
    if (!before) tx.remove(collection, id);
    else if (!after) {
      if (!current && canExist(tx, collection, before)) tx.put(collection, before);
    } else if (current) {
      tx.update(collection, id, revertedFields(before, after, current, restoresDates));
    }
  }
  const reverted = tx.changes();
  // Undoing sets dates of its own. They are no reason to say that something was undone.
  const ignored = restoresDates ? { datesSetAt: null } : NO_DATES;
  const isReal = ({ before, after }: EntityChange) =>
    !before || !after || !isSame({ ...before, ...ignored }, { ...after, ...ignored });
  return reverted.some(isReal) ? reverted : [];
}

const NO_DATES = { createdAt: null, updatedAt: null, datesSetAt: null };

/** Whether removing what this step created would destroy work that is not part of it. */
function isWorkedOnSince(tx: RecordingTx, changes: readonly EntityChange[]): boolean {
  const ownIds = new Set(changes.map(({ id }) => id));
  const newIds = new Set(changes.filter(({ before }) => !before).map(({ id }) => id));
  return changes.some(({ collection, id, before, after }) => {
    if (before || !after) return false;
    const current = tx.get(collection, id);
    // What is gone needs no protection, except that a new board was changed by removing something.
    if (!current) return collection === 'boardNodes' && newIds.has(after.boardId);
    // The dates do not count: undoing a later edit sets a new one.
    const isEdited = !isSame({ ...current, ...NO_DATES }, { ...after, ...NO_DATES });
    return isEdited || isInUse(tx, collection, id, ownIds);
  });
}

const rank = (collection: CollectionName): number =>
  ['topics', 'concepts', 'boards', 'questions'].includes(collection) ? 0 : 1;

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
