import { z } from '@hono/zod-openapi';
import { MOST_DAYS, type DateFilter } from '@/domain';
import type { Condition } from './selection';

/*
 * Filters by date. In the app the days are those of the computer that it runs on. The server does not know where the user
 * is, so whoever asks can say it, and gets the days of UTC otherwise.
 */

export const FORM_OF_DATES = `has to be a number of days from 1 to ${MOST_DAYS}, such as 7, or two days with ".." between them, such as 2027-01-01..2027-01-31, of which one can be missing`;

const isEnd = (text: string) => text === '' || z.iso.date().safeParse(text).success;

/** A date filter as one text, because a list in an address has no room for more. Null if it is none. */
export function dateFilterFrom(text: string): DateFilter | null {
  if (/^\d+$/.test(text)) {
    const days = Number(text);
    return days >= 1 && days <= MOST_DAYS ? { type: 'last', days } : null;
  }
  const [from = '', to, ...more] = text.split('..');
  if (to === undefined || more.length > 0 || !isEnd(from) || !isEnd(to)) return null;
  return { type: 'between', from: from || null, to: to || null };
}

/** The other way round. Undefined when it lets everything through. */
export function textOfDates(filter: DateFilter): string | undefined {
  if (filter.type === 'last') return String(filter.days);
  return filter.type === 'between' ? `${filter.from ?? ''}..${filter.to ?? ''}` : undefined;
}

function isTimeZone(name: string): boolean {
  try {
    return Boolean(new Intl.DateTimeFormat('en', { timeZone: name }));
  } catch {
    return false;
  }
}

export const timeZoneField = z
  .string()
  .refine(isTimeZone, 'has to be the name of a time zone, such as Asia/Tokyo')
  .default('UTC')
  .meta({
    description:
      'Where the user is, such as Asia/Tokyo: every filter with days takes them as they begin and end there. Without it, those of UTC',
  });

const DAY = 86_400_000;
/** The database compares dates as texts, and a year with five digits would come first. */
const LAST_MOMENT = Date.parse('9999-12-31T23:59:59.999Z');

/** In Sweden, a date is written as here: "2027-01-31". */
export const dayAt = (moment: number, timeZone: string) =>
  new Date(moment).toLocaleDateString('sv', { timeZone });

/** How much later the clocks there are than those of UTC. */
const aheadAt = (moment: number, timeZone: string) =>
  Date.parse(`${new Date(moment).toLocaleString('sv', { timeZone })}Z`) - moment || 0;

/** `day` begins at UTC midnight. When clocks are changed at midnight, only one of two moments is the beginning. */
function startOf(day: number, timeZone: string): string {
  const possible = [day - DAY, day + DAY]
    .map((near) => day - aheadAt(near, timeZone))
    .toSorted((a, b) => a - b);
  const name = new Date(day).toISOString().slice(0, 10);
  const start = possible.find((moment) => dayAt(moment, timeZone) === name) ?? possible[1]!;
  return new Date(Math.min(start, LAST_MOMENT)).toISOString();
}

/** What `matchesDate` says in the app. */
export function isWithin(
  column: string,
  filter: DateFilter | undefined,
  timeZone: string,
  now = Date.now(),
): Condition[] {
  if (!filter || filter.type === 'any') return [];
  const [first, last] =
    filter.type === 'last'
      ? [Date.parse(dayAt(now, timeZone)) - (filter.days - 1) * DAY, null]
      : [filter.from && Date.parse(filter.from), filter.to && Date.parse(filter.to)];
  return [
    ...(typeof first === 'number'
      ? [{ sql: `${column} >= ?`, values: [startOf(first, timeZone)] }]
      : []),
    ...(typeof last === 'number'
      ? [{ sql: `${column} < ?`, values: [startOf(last + DAY, timeZone)] }]
      : []),
  ];
}
