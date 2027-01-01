import type { IsoDateTime } from '../entities/common';
import { MOST_DAYS } from './conditions';

/** Days as the user sees them, “2027-01-31”. An end that is missing is open. */
export type DateFilter =
  | { type: 'any' }
  /** Today is the last of them, whenever somebody looks. */
  | { type: 'last'; days: number }
  | { type: 'between'; from: string | null; to: string | null };

export const ANY_DATE: DateFilter = { type: 'any' };

/** The day of a moment where the user is. */
export function dayOf(at: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${String(at.getFullYear()).padStart(4, '0')}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/** The server asks its database for the same, in `server/shared/dates.ts`. */
export function matchesDate(at: IsoDateTime, filter: DateFilter, now: Date): boolean {
  if (filter.type === 'any') return true;
  const day = dayOf(new Date(at));
  if (filter.type === 'last') {
    // A program could have saved any number in a view.
    const days = Math.min(filter.days, MOST_DAYS);
    const first = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1);
    return day >= dayOf(first);
  }
  return (!filter.from || day >= filter.from) && (!filter.to || day <= filter.to);
}
