import type { EarlierRecord } from '@/data';
import { isSame } from '@/domain';
import type { Details, FieldName } from './fields';

/** One change of a record, with what these fields contained before. */
export interface FieldChange extends Pick<EarlierRecord, 'revision' | 'kind' | 'at' | 'actor'> {
  fields: FieldName[];
  before: Details;
}

type State = Omit<EarlierRecord, 'value'> & { value: Details };

/**
 * What was changed, latest first. The server keeps complete records; this finds the fields that differ from what
 * came after. `states` is ordered the same way, and `present` is the record as it is now, and `names` are
 * the fields to look at.
 */
export function findChanges(
  states: readonly State[],
  present: Details,
  names: readonly FieldName[],
): FieldChange[] {
  let newer = present;
  const changes: FieldChange[] = [];
  for (const [index, state] of states.entries()) {
    const { value, kind, revision, at, actor } = state;
    const fields = names.filter(
      (field) =>
        isWorthShowing(field, value, newer) &&
        // An overruled edit is kept as a whole record, so it also has old values that nobody edited then.
        (kind !== 'lost' || !isListedLater(field, value, states.slice(index + 1))),
    );
    if (fields.length > 0) changes.push({ revision, kind, at, actor, fields, before: value });
    if (kind !== 'lost') newer = value;
  }
  return changes;
}

function isWorthShowing(field: FieldName, before: Details, after: Details): boolean {
  if (isSame(before[field], after[field])) return false;
  // Rating a recall changes the confidence as well, and the reviews of the question show that already.
  if (field === 'confidence') return before.reviewCount === after.reviewCount;
  // It is saved while the user is typing. Half a word is of no use when the whole one is there.
  if (field === 'note') return !isWithin(before.note ?? '', after.note ?? '');
  return true;
}

const isListedLater = (field: FieldName, value: Details, older: readonly State[]): boolean =>
  older.some((state) => state.kind !== 'lost' && isSame(state.value[field], value[field]));

/** Whether the user has only added something, in one place. */
function isWithin(part: string, whole: string): boolean {
  let before = 0;
  while (before < part.length && part[before] === whole[before]) before += 1;
  let after = 0;
  while (after < part.length - before && part.at(-1 - after) === whole.at(-1 - after)) after += 1;
  return before + after === part.length && whole.length >= part.length;
}
