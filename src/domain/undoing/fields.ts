import type { Id } from '../entities';
import { nowIso } from '../ids';
import { isSame } from '../same';
import type { CollectionName, Collections } from '../transaction';

/** For comparing records without them: new dates alone are no difference that anybody can see. */
export const NO_DATES = { createdAt: null, updatedAt: null, datesSetAt: null };

/** Does to `current` what has turned the list `before` into `after`, and leaves everything else in it alone. */
export const applyListChange = (
  before: readonly Id[],
  after: readonly Id[],
  current: readonly Id[],
): Id[] => [
  ...current.filter((id) => after.includes(id) || !before.includes(id)),
  ...after.filter((id) => !before.includes(id) && !current.includes(id)),
];

/**
 * What takes a change of a record back: only fields that still hold the value from this change, so that later edits
 * survive. In a list of ids, only what the change has added and removed.
 */
export function revertedFields<T extends Collections[CollectionName]>(
  before: T,
  after: T,
  current: T,
  /** The dates are what was changed. Undoing anything else is a modification of its own. */
  restoresDates: boolean,
): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof T>) {
    if (isSame(before[key], after[key])) continue;
    if (key === 'datesSetAt') Object.assign(patch, { datesSetAt: nowIso() });
    else if (key === 'updatedAt' && !restoresDates) Object.assign(patch, { updatedAt: nowIso() });
    else if (isSame(current[key], after[key])) patch[key] = before[key];
    else if (isIdList(before[key]) && isIdList(after[key]) && isIdList(current[key])) {
      patch[key] = applyListChange(after[key], before[key], current[key]) as T[keyof T];
    }
  }
  return patch;
}

export const isIdList = (value: unknown): value is readonly Id[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');
