import { toBase64Url, type Permission } from '@/contract';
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
  /** A browser that has signed in, a key for programs, or an AI that the user has connected (`server/connect`). */
  kind: 'browser' | 'key' | 'ai';
  name: string;
  permission: Permission;
  /** Whether it may correct what the user has practiced. Keys could, before there was a choice, and those from then still can. */
  mayCorrectPractice: boolean;
  /** Where an AI is, such as "chatgpt.com". */
  address: string | null;
  createdAt: IsoDateTime;
  lastUsedAt: IsoDateTime;
  expiresAt: IsoDateTime | null;
}

/** A key that may only read is stored as "reader", see `0009_ai_connections.sql`. */
const storedKind = (kind: Session['kind'], permission: Permission) =>
  kind === 'key' && permission === 'read' ? 'reader' : kind;

const COLUMNS = `s.id, s.kind, s.name, s.permission, s.address, s.created_at AS createdAt, s.last_used_at AS lastUsedAt,
  s.expires_at AS expiresAt`;

interface Row extends Omit<Session, 'kind' | 'permission' | 'mayCorrectPractice'> {
  kind: Session['kind'] | 'reader';
  /** "before": the key is older than the choice. */
  permission: Permission | 'before';
}

const toSession = ({ kind, permission, ...rest }: Row): Session => ({
  ...rest,
  kind: kind === 'reader' ? 'key' : kind,
  permission: permission === 'read' ? 'read' : 'write',
  mayCorrectPractice: kind === 'browser' || permission === 'before',
});

/** What an AI sends with each request begins like this. It is valid for a while, and only at the address for AIs. */
export const AI_TOKEN = 'hsa_';

/** Only a hash of the token is stored, so nobody can sign in with what is in the database. */
export async function createSession(
  db: D1Database,
  kind: 'browser' | 'key',
  name: string,
  permission: Permission = 'write',
): Promise<{ session: Session; token: string }> {
  const random = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const token = kind === 'key' ? `hsk_${random}` : random;
  const now = nowIso();
  const session: Session = {
    id: `ses_${crypto.randomUUID()}`,
    kind,
    name,
    permission,
    mayCorrectPractice: kind === 'browser',
    address: null,
    createdAt: now,
    lastUsedAt: now,
    expiresAt: kind === 'key' ? null : new Date(Date.now() + IDLE).toISOString(),
  };
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at < ?1').bind(now),
    db
      .prepare(
        `INSERT INTO sessions (id, token_hash, kind, name, permission, created_at, last_used_at, expires_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6, ?7)`,
      )
      .bind(
        session.id,
        await hashSecret(token),
        storedKind(kind, permission),
        name,
        permission,
        now,
        session.expiresAt,
      ),
  ]);
  return { session, token };
}

/**
 * The session with this token, if it is still valid. Notes that it was used, but not every time, because that costs a
 * write. The first use counts, so that the list of keys shows which ones nobody has used yet.
 */
export async function findSession(db: D1Database, token: string): Promise<Session | null> {
  const row = await (
    token.startsWith(AI_TOKEN)
      ? db
          .prepare(
            `SELECT ${COLUMNS} FROM ai_tokens t CROSS JOIN sessions s ON s.id = t.session_id
             WHERE t.token_hash = ?1 AND t.kind = 'access' AND t.expires_at > ?2`,
          )
          .bind(await hashSecret(token), nowIso())
      : db
          .prepare(`SELECT ${COLUMNS} FROM sessions s WHERE s.token_hash = ?1`)
          .bind(await hashSecret(token))
  ).first<Row>();
  const now = Date.now();
  if (!row || (row.expiresAt && Date.parse(row.expiresAt) <= now)) return null;
  const session = toSession(row);
  const isDue =
    session.lastUsedAt === session.createdAt || now - Date.parse(session.lastUsedAt) > HOUR;
  if (!isDue) return session;
  const latest = Date.parse(session.createdAt) + LONGEST;
  // How long an AI stays connected is decided when it renews its access.
  const expiresAt =
    session.kind === 'browser'
      ? new Date(Math.min(now + IDLE, latest)).toISOString()
      : session.expiresAt;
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
      `SELECT ${COLUMNS} FROM sessions s WHERE s.expires_at IS NULL OR s.expires_at > ?1 ORDER BY s.last_used_at DESC`,
    )
    .bind(nowIso())
    .all<Row>();
  return results.map(toSession);
}

export async function deleteSession(db: D1Database, id: string): Promise<boolean> {
  const [deleted] = await db.batch([
    db.prepare('DELETE FROM sessions WHERE id = ?1').bind(id),
    db.prepare('DELETE FROM ai_tokens WHERE session_id = ?1').bind(id),
  ]);
  return deleted!.meta.changes > 0;
}

/**
 * Counts from the next request. A browser can always do everything, so there is nothing to change. A key from before keeps all that it may
 * do when nothing changes for it.
 */
export const changePermission = async (
  db: D1Database,
  id: string,
  permission: Permission,
): Promise<boolean> =>
  (
    await db
      .prepare(
        `UPDATE sessions SET permission = iif(permission = 'before' AND ?2 = 'write', permission, ?2),
           kind = iif(kind = 'ai', kind, iif(?2 = 'read', 'reader', 'key'))
         WHERE id = ?1 AND kind <> 'browser'`,
      )
      .bind(id, permission)
      .run()
  ).meta.changes > 0;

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
