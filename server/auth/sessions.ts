import { toBase64Url } from '@/contract';
import { nowIso, type IsoDateTime } from '@/domain';
import { hashSecret } from './password';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/** A browser that has not been used for this long has to sign in again. */
const IDLE = 30 * DAY;
/** And every browser has to after this time. */
const LONGEST = 180 * DAY;

export interface Session {
  id: string;
  /** A browser that has signed in, or a key for programs, which the user can take back. */
  kind: 'browser' | 'key';
  name: string;
  createdAt: IsoDateTime;
  lastUsedAt: IsoDateTime;
  expiresAt: IsoDateTime | null;
}

const COLUMNS =
  'id, kind, name, created_at AS createdAt, last_used_at AS lastUsedAt, expires_at AS expiresAt';

/** Only a hash of the token is stored, so nobody can sign in with what is in the database. */
export async function createSession(
  db: D1Database,
  kind: Session['kind'],
  name: string,
): Promise<{ session: Session; token: string }> {
  const random = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const token = kind === 'key' ? `hsk_${random}` : random;
  const now = nowIso();
  const session: Session = {
    id: `ses_${crypto.randomUUID()}`,
    kind,
    name,
    createdAt: now,
    lastUsedAt: now,
    expiresAt: kind === 'key' ? null : new Date(Date.now() + IDLE).toISOString(),
  };
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at < ?1').bind(now),
    db
      .prepare(
        'INSERT INTO sessions (id, token_hash, kind, name, created_at, last_used_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)',
      )
      .bind(session.id, await hashSecret(token), kind, name, now, session.expiresAt),
  ]);
  return { session, token };
}

/**
 * The session with this token, if it is still valid. Notes that it was used, but not every time, because that costs a
 * write. The first use counts, so that the list of keys shows which ones nobody has used yet.
 */
export async function findSession(db: D1Database, token: string): Promise<Session | null> {
  const session = await db
    .prepare(`SELECT ${COLUMNS} FROM sessions WHERE token_hash = ?1`)
    .bind(await hashSecret(token))
    .first<Session>();
  const now = Date.now();
  if (!session || (session.expiresAt && Date.parse(session.expiresAt) <= now)) return null;
  const isDue =
    session.lastUsedAt === session.createdAt || now - Date.parse(session.lastUsedAt) > HOUR;
  if (!isDue) return session;
  const latest = Date.parse(session.createdAt) + LONGEST;
  const expiresAt = session.expiresAt && new Date(Math.min(now + IDLE, latest)).toISOString();
  try {
    await db
      .prepare('UPDATE sessions SET last_used_at = ?1, expires_at = ?2 WHERE id = ?3')
      .bind(new Date(now).toISOString(), expiresAt, session.id)
      .run();
  } catch (error) {
    // For example, nothing can be written any more today. Reading has to go on.
    console.warn(JSON.stringify({ event: 'use_not_noted', message: String(error) }));
    return session;
  }
  return { ...session, expiresAt };
}

/** Latest first. */
export async function listSessions(db: D1Database): Promise<Session[]> {
  const { results } = await db
    .prepare(
      `SELECT ${COLUMNS} FROM sessions WHERE expires_at IS NULL OR expires_at > ?1 ORDER BY last_used_at DESC`,
    )
    .bind(nowIso())
    .all<Session>();
  return results;
}

export const deleteSession = async (db: D1Database, id: string): Promise<boolean> =>
  (await db.prepare('DELETE FROM sessions WHERE id = ?1').bind(id).run()).meta.changes > 0;

/** Signs out all browsers but one. Keys stay, because programs could not get a new one on their own. */
export const deleteOtherBrowsers = (db: D1Database, id: string): D1PreparedStatement =>
  db.prepare("DELETE FROM sessions WHERE kind = 'browser' AND id <> ?1").bind(id);

const BROWSERS: readonly [part: string, name: string][] = [
  ['Edg/', 'Edge'],
  ['OPR/', 'Opera'],
  ['Firefox/', 'Firefox'],
  ['Chrome/', 'Chrome'],
  ['Safari/', 'Safari'],
];
const SYSTEMS: readonly [part: string, name: string][] = [
  ['Windows', 'Windows'],
  ['Android', 'Android'],
  ['iPhone', 'iPhone'],
  ['iPad', 'iPad'],
  ['Mac OS', 'macOS'],
  ['Linux', 'Linux'],
];

/** For example "Edge on Windows", so that the user recognizes it in the list. */
export function describeBrowser(userAgent: string | undefined): string {
  const find = (list: typeof BROWSERS) => list.find(([part]) => userAgent?.includes(part))?.[1];
  const [browser, system] = [find(BROWSERS), find(SYSTEMS)];
  return browser && system ? `${browser} on ${system}` : (browser ?? 'Unknown browser');
}
