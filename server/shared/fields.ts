import {
  findDatesProblem,
  setDates,
  type DatedCollection,
  type Id,
  type Timestamps,
} from '@/domain';
import { ApiError } from '../http/errors';
import { isOneOf, type Condition } from './selection';
import type { WorkingCopy } from './working-copy';

export const hasOneOf = (
  column: string,
  values: readonly (string | number)[] | undefined,
): Condition[] => (values ? [isOneOf(column, values)] : []);

/** The order of a list. Priorities and the like have no order in the alphabet. */
export const ORDERS = {
  title: 't.title COLLATE NOCASE, t.id',
  modified: 't.updated_at DESC, t.id',
  created: 't.created_at DESC, t.id',
} as const;

const PROBLEMS = {
  invalid: 'has to be a date such as "2026-12-20T17:05:12.000Z"',
  future: 'must not be in the future',
  reversed: 'has to be such that it was created before it was edited',
};

/** Has to come last, because every other change sets the date of the last edit. */
export function changeDates(
  copy: WorkingCopy,
  collection: DatedCollection,
  id: Id,
  { createdAt, updatedAt }: Partial<Timestamps>,
): void {
  const current = copy.get(collection, id);
  const patch = {
    ...(createdAt && { createdAt: new Date(createdAt).toISOString() }),
    ...(updatedAt && { updatedAt: new Date(updatedAt).toISOString() }),
  };
  const isSame = Object.entries(patch).every(
    ([field, date]) => current?.[field as keyof Timestamps] === date,
  );
  if (!current || isSame) return;
  const problem = findDatesProblem(current, patch);
  if (problem) {
    const field = createdAt ? 'createdAt' : 'updatedAt';
    throw new ApiError('bad_request', `body.${field}: ${PROBLEMS[problem]}`);
  }
  setDates(copy, collection, id, patch);
}
