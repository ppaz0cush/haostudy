import { ApiError } from '../http/errors';

const MINUTE = 60_000;
/** Enough for somebody who has forgotten which password it was. */
const PER_CLIENT = { most: 10, within: 15 * MINUTE };
/** Whoever attacks from many addresses must not get further either. */
const IN_TOTAL = { most: 100, within: 60 * MINUTE };
const EVERYBODY = '*';

export interface Client {
  /** Where the attempt comes from. */
  id: string;
  /** Somebody has signed in there before, so what others do does not matter. */
  isKnown: boolean;
}

/**
 * The address of whoever sends a request. Cloudflare sets the header itself. Whoever has an IPv6 address has billions
 * of them, so only the part that belongs to the connection counts.
 */
export function clientOf(headers: Headers): string {
  const address = headers.get('CF-Connecting-IP') ?? 'local';
  if (!address.includes(':')) return address;
  const [start = ''] = address.split('::');
  return `${start.split(':').slice(0, 4).join(':')}::/64`;
}

const EXCEEDED = `
  SELECT f.until FROM json_each(?1) AS counter JOIN failed_sign_ins AS f ON f.client = counter.value ->> 'client'
  WHERE f.attempts >= counter.value ->> 'most'`;

/**
 * Counts an attempt, and fails when there were too many. That happens in one step and before the password is checked:
 * otherwise, a hundred attempts at the same moment would all see that there was none before. Refusing writes nothing and
 * reads a handful of rows, because both are limited per day, and anybody can make the server do it.
 */
export async function countAttempt(db: D1Database, { id, isKnown }: Client): Promise<void> {
  const now = Date.now();
  const counters = [
    { client: id, ...PER_CLIENT },
    ...(isKnown ? [] : [{ client: EVERYBODY, ...IN_TOTAL }]),
  ].map(({ client, most, within }) => ({
    client,
    most,
    until: new Date(now + within).toISOString(),
  }));
  const list = JSON.stringify(counters);
  const [, counted, exceeded] = await db.batch<{ until: string }>([
    db.prepare('DELETE FROM failed_sign_ins WHERE until <= ?1').bind(new Date(now).toISOString()),
    db
      .prepare(
        `INSERT INTO failed_sign_ins (client, attempts, until)
         SELECT value ->> 'client', 1, value ->> 'until' FROM json_each(?1) WHERE NOT EXISTS (${EXCEEDED})
         ON CONFLICT (client) DO UPDATE SET attempts = attempts + 1
         RETURNING until`,
      )
      .bind(list),
    db.prepare(`${EXCEEDED} ORDER BY f.until DESC`).bind(list),
  ]);
  if (counted!.results.length > 0) return;
  const wait = Math.max(Date.parse(exceeded?.results[0]?.until ?? '') - now || MINUTE, 1000);
  const minutes = Math.ceil(wait / MINUTE);
  throw new ApiError(
    'too_many_attempts',
    `There were too many wrong passwords. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`,
    undefined,
    { 'Retry-After': String(Math.ceil(wait / 1000)) },
  );
}

/** The password was right, so the attempt was no wrong one after all. */
export async function forgetAttempts(db: D1Database, { id, isKnown }: Client): Promise<void> {
  const statements = [db.prepare('DELETE FROM failed_sign_ins WHERE client = ?1').bind(id)];
  if (!isKnown) {
    const uncount = 'UPDATE failed_sign_ins SET attempts = attempts - 1 WHERE client = ?1';
    statements.push(db.prepare(uncount).bind(EVERYBODY));
  }
  await db.batch(statements);
}
