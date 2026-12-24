import type { Id, Timestamps } from '../entities';
import { nowIso } from '../ids';
import type { Tx } from '../transaction';

/** Collections whose dates the user can correct. */
export type DatedCollection = 'concepts' | 'questions' | 'boards';
export type DatesProblem = 'invalid' | 'future' | 'reversed';

/** Seconds cannot be chosen, so two dates in the same minute count as equal. */
const minuteOf = (date: string) => Math.floor(Date.parse(date) / 60_000);

/** Why these dates cannot be set; null when they can. */
export function findDatesProblem(
  current: Timestamps,
  patch: Partial<Timestamps>,
  now: string = nowIso(),
): DatesProblem | null {
  const { createdAt, updatedAt } = { ...current, ...patch };
  if (Object.values(patch).some((date) => Number.isNaN(Date.parse(date)))) return 'invalid';
  // A modification date in the future would also hide every later edit.
  if (Object.values(patch).some((date) => date > now)) return 'future';
  return minuteOf(createdAt) > minuteOf(updatedAt) ? 'reversed' : null;
}

/** Corrects when something was created or modified. The next edit counts as a modification again. */
export function setDates(
  tx: Tx,
  collection: DatedCollection,
  id: Id,
  patch: Partial<Timestamps>,
): boolean {
  const current = tx.get(collection, id);
  if (!current || findDatesProblem(current, patch)) return false;
  const { createdAt, updatedAt } = { ...current, ...patch };
  tx.update(collection, id, {
    createdAt,
    updatedAt: updatedAt < createdAt ? createdAt : updatedAt,
    datesSetAt: nowIso(),
  });
  return true;
}
