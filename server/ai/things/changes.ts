import type { RecordHistory, TableName } from '@/contract';
import { spreadValues } from '@/domain';
import { isTold } from '../names';

/** The fields of a record. */
export type Values = Readonly<Record<string, unknown>>;

/** They follow from something else, which has a history of its own. */
const FOLLOWS = new Set(['id', 'updatedAt', 'lastResult', 'practicedAt', 'practiceCount']);

const isSame = (one: unknown, other: unknown): boolean =>
  JSON.stringify(one ?? null) === JSON.stringify(other ?? null);

/** The app leaves out the same (src/features/history/field-history.ts). */
function isWorthTelling(field: string, before: Values, after: Values | null): boolean {
  if (FOLLOWS.has(field) || isSame(before[field], after?.[field])) return false;
  // It is saved while the user is typing. Half a sentence is of no use when the whole one is there.
  return (
    !after ||
    field !== 'missed' ||
    !String(after[field] ?? '').includes(String(before[field] ?? ''))
  );
}

const pick = (values: Values, fields: readonly string[]) =>
  Object.fromEntries(fields.map((field) => [field, values[field] ?? null]));

const KINDS = { update: 'changed', delete: 'deleted', lost: 'overruled' };

/**
 * The server keeps complete records, the latest first. This finds what is different in the one that came after, which is `present` for the
 * first, or null when it was deleted.
 */
export function changesOf(
  table: TableName,
  states: RecordHistory['states'],
  present: Values | null,
) {
  // Each field of the user is one of its own, “field:<id>”, as `restore` takes it.
  const values = states.map(({ value }): Values => spreadValues(value));
  let after: Values = present ? spreadValues(present) : {};
  return states.flatMap(({ revision, kind, at, actor }, index) => {
    const before = values[index]!;
    // An overruled edit is kept as a whole, so it also has old values that nobody edited then.
    const isOld = (field: string) =>
      kind === 'lost' &&
      states.some(
        (state, other) =>
          other > index && state.kind !== 'lost' && isSame(values[other]![field], before[field]),
      );
    const newer = kind === 'delete' ? null : after;
    const fields = Object.keys({ ...before, ...newer }).filter(
      (field) => isTold(table, field) && isWorthTelling(field, before, newer) && !isOld(field),
    );
    if (kind !== 'lost') after = before;
    if (fields.length === 0) return [];
    return [
      {
        revision,
        at,
        by: actor,
        kind: KINDS[kind],
        before: pick(before, fields),
        ...(newer && { after: pick(newer, fields) }),
      },
    ];
  });
}
