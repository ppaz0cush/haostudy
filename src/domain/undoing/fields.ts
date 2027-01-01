import type { Id } from '../entities';
import { gatherValues, ownFieldIn, spreadValues } from '../field-values';
import { nowIso } from '../ids';
import { isSame } from '../same';
import type { CollectionName, Collections, Tx } from '../transaction';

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

/** They only follow from the results of practice: whoever takes one back counts them again (`summarizeResults`). */
export const SUMMARY: readonly string[] = ['lastResult', 'practicedAt', 'practiceCount'];

/** Whether the value of a property is a list, of which each item was chosen on its own. The one choice of a field that can only have one is no list. */
export type IsList = (name: string, ...values: readonly unknown[]) => boolean;
export const listsIn =
  (tx: Pick<Tx, 'get'>): IsList =>
  (name, ...values) => {
    const fieldId = ownFieldIn(name);
    return fieldId === null
      ? values.every(isIdList)
      : tx.get('fields', fieldId)?.isMultiple === true;
  };

/**
 * What takes a change of a record back: only fields that still hold the value from this change, so that later edits
 * survive. In a list of ids, only what the change has added and removed.
 */
export const revertedFields = <T extends Collections[CollectionName]>(
  before: T,
  after: T,
  current: T,
  restoresDates: boolean,
  isList: IsList,
): Partial<T> =>
  gatherValues(
    current,
    revertedProperties(
      spreadValues(before),
      spreadValues(after),
      spreadValues(current),
      restoresDates,
      isList,
    ),
  );

type Properties = Record<string, unknown>;
const asList = (value: unknown): readonly Id[] => (isIdList(value) ? value : []);

/** The same with each field of the user as a property of its own. */
export function revertedProperties(
  before: Properties,
  after: Properties,
  current: Properties,
  /** The dates are what was changed. Undoing anything else is a modification of its own. */
  restoresDates: boolean,
  isList: IsList,
): Properties {
  const patch: Properties = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const [old, left, now] = [before[key], after[key], current[key]];
    if (isSame(old, left) || SUMMARY.includes(key)) continue;
    if (key === 'datesSetAt') patch[key] = nowIso();
    else if (key === 'updatedAt' && !restoresDates) patch[key] = nowIso();
    else if (isSame(now, left)) patch[key] = old;
    else if (isList(key, old, left, now)) {
      patch[key] = applyListChange(asList(left), asList(old), asList(now));
    }
  }
  return patch;
}

export const isIdList = (value: unknown): value is readonly Id[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');
