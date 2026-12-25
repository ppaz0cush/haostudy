import { nowIso } from '@/domain';
import { ApiError } from '../http/errors';

const MINUTE = 60_000;
/** Enough for somebody who has forgotten which password it was. */
const PER_CLIENT = { attempts: 10, within: 15 * MINUTE };
/** Whoever attacks from many addresses must not get further either. */
const IN_TOTAL = { attempts: 100, within: 60 * MINUTE };

/**
 * Where an attempt comes from. Cloudflare sets the header itself. Whoever has an IPv6 address has billions of
 * them, so only the part that belongs to the connection counts.
 */
export function clientOf(headers: Headers): string {
  const address = headers.get('CF-Connecting-IP') ?? 'local';
  if (!address.includes(':')) return address;
  const [start = ''] = address.split('::');
  return `${start.split(':').slice(0, 4).join(':')}::/64`;
}

/** Fails while there were too many wrong attempts. That is only read, so it costs no writes, which are limited. */
export async function requireFewAttempts(db: D1Database, client: string): Promise<void> {
  const since = (duration: number) => new Date(Date.now() - duration).toISOString();
  const [own, all] = await db.batch<{ attempts: number }>([
    db
      .prepare('SELECT count(*) AS attempts FROM failed_sign_ins WHERE at > ?1 AND client = ?2')
      .bind(since(PER_CLIENT.within), client),
    db
      .prepare('SELECT count(*) AS attempts FROM failed_sign_ins WHERE at > ?1')
      .bind(since(IN_TOTAL.within)),
  ]);
  const isTooMany = (result: typeof own, { attempts }: { attempts: number }) =>
    (result?.results[0]?.attempts ?? 0) >= attempts;
  const exceeded = isTooMany(own, PER_CLIENT) ? PER_CLIENT : isTooMany(all, IN_TOTAL) && IN_TOTAL;
  if (!exceeded) return;
  throw new ApiError(
    'too_many_attempts',
    `There were too many wrong passwords. Try again in ${exceeded.within / MINUTE} minutes`,
    undefined,
    { 'Retry-After': String(exceeded.within / 1000) },
  );
}

export async function noteFailure(db: D1Database, client: string): Promise<void> {
  const outdated = new Date(Date.now() - IN_TOTAL.within).toISOString();
  await db.batch([
    db.prepare('DELETE FROM failed_sign_ins WHERE at <= ?1').bind(outdated),
    db.prepare('INSERT INTO failed_sign_ins (client, at) VALUES (?1, ?2)').bind(client, nowIso()),
  ]);
}

export async function forgetFailures(db: D1Database, client: string): Promise<void> {
  await db.prepare('DELETE FROM failed_sign_ins WHERE client = ?1').bind(client).run();
}
