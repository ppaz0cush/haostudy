import { toBase64Url, type Permission } from '@/contract';
import { hashSecret, isEqual } from '../auth/password';
import { AI_TOKEN, deleteSession } from '../auth/sessions';
import type { Env } from '../env';
import { OAuthError } from './errors';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** An AI fetches what it gets for the code at once. */
const CODE = 5 * MINUTE;
const ACCESS = HOUR;
/** On the website it is always the same. For development it can be shorter, to see an AI renew its access. */
const accessLifetime = ({ ENVIRONMENT, ACCESS_TOKEN_SECONDS }: Env): number =>
  ENVIRONMENT === 'local' && ACCESS_TOKEN_SECONDS ? Number(ACCESS_TOKEN_SECONDS) * 1000 : ACCESS;
/** An AI that is not used for this long has to ask the user again. */
const REFRESH = 90 * DAY;
/**
 * So long can a refresh token still be used after it was: the answer was lost, or several processes of one program use what they have stored. And so long
 * the server remembers that a code was used.
 */
const GRACE = DAY;
/**
 * Within an hour. An AI that repeats itself must not use up what may be written in a day. But each new process of a program on this computer renews once
 * when it starts, and there can be dozens of them.
 */
const MOST_RENEWALS = 100;

const PREFIXES = { code: 'hsc_', access: AI_TOKEN, refresh: 'hsr_' } as const;
type Kind = keyof typeof PREFIXES;

async function createToken(kind: Kind) {
  const token = PREFIXES[kind] + toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  return { token, hash: await hashSecret(token) };
}

const after = (duration: number) => new Date(Date.now() + duration).toISOString();

const deleteExpired = (db: D1Database): D1PreparedStatement[] =>
  ['ai_tokens', 'sessions'].map((table) =>
    db.prepare(`DELETE FROM ${table} WHERE expires_at <= ?1`).bind(after(0)),
  );

/** What the exchange of a code has to repeat. */
interface Asked {
  redirectUri: string;
  challenge: string;
}

export interface NewAi extends Asked {
  name: string;
  permission: Permission;
  clientId: string;
  address: string | null;
}

/** The user has let an AI in. Returns the code with which it fetches its tokens. Until then, it disappears together with the code. */
export async function letIn(
  db: D1Database,
  { name, permission, clientId, address, redirectUri, challenge }: NewAi,
): Promise<string> {
  const id = `ses_${crypto.randomUUID()}`;
  const { token, hash } = await createToken('code');
  const asked: Asked = { redirectUri, challenge };
  await db.batch([
    ...deleteExpired(db),
    db
      .prepare(
        // It has no token of its own, and an id is never the hash of one.
        `INSERT INTO sessions (id, token_hash, kind, name, permission, client_id, address, created_at, last_used_at, expires_at)
         VALUES (?1, ?1, 'ai', ?2, ?3, ?4, ?5, ?6, ?6, ?7)`,
      )
      .bind(id, name, permission, clientId, address, after(0), after(CODE)),
    db
      .prepare(
        `INSERT INTO ai_tokens (token_hash, session_id, kind, expires_at, request) VALUES (?1, ?2, 'code', ?3, ?4)`,
      )
      .bind(hash, id, after(CODE), JSON.stringify(asked)),
  ]);
  return token;
}

/** What an AI has in its hand, and to which connection it belongs. */
interface Held {
  sessionId: string;
  clientId: string;
  permission: Permission;
  usedAt: string | null;
  request: string | null;
}

const find = async (db: D1Database, token: string): Promise<(Held & { kind: Kind }) | null> =>
  db
    .prepare(
      `SELECT t.kind, t.session_id AS sessionId, t.used_at AS usedAt, t.request, s.client_id AS clientId, s.permission
       FROM ai_tokens t JOIN sessions s ON s.id = t.session_id WHERE t.token_hash = ?1 AND t.expires_at > ?2`,
    )
    .bind(await hashSecret(token), after(0))
    .first();

/** Only reads, so nobody can make the server write with something that is not valid. */
async function requireHeld(
  db: D1Database,
  kind: Kind,
  token: string,
  clientId: string,
): Promise<Held> {
  const held = await find(db, token);
  if (held?.kind !== kind || held.clientId !== clientId) {
    throw new OAuthError('invalid_grant', 'It is not valid, or not any more. Ask the user again');
  }
  return held;
}

/** What an AI gets, as the standard calls it. */
export interface Tokens {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}

/**
 * Makes new tokens in exchange for a code or a refresh token. The database decides in one step whether that is still possible: of two requests at the same
 * moment, only one can use a code. Null when it was not possible.
 */
async function exchange(env: Env, token: string, { permission }: Held): Promise<Tokens | null> {
  const { DB: db } = env;
  const lifetime = accessLifetime(env);
  const old = await hashSecret(token);
  const [access, refresh] = await Promise.all([createToken('access'), createToken('refresh')]);
  const [, , created] = await db.batch([
    ...deleteExpired(db),
    db
      .prepare(
        `INSERT INTO ai_tokens (token_hash, session_id, kind, expires_at)
         SELECT ?1, t.session_id, 'access', ?2 FROM ai_tokens t
         WHERE t.token_hash = ?3 AND (t.kind = 'refresh' OR t.used_at IS NULL)
           AND (SELECT count(*) FROM ai_tokens o WHERE o.session_id = t.session_id AND o.kind = 'access') < ?4`,
      )
      .bind(access.hash, after(lifetime), old, MOST_RENEWALS),
    db
      .prepare(
        `INSERT INTO ai_tokens (token_hash, session_id, kind, expires_at)
         SELECT ?2, session_id, 'refresh', ?3 FROM ai_tokens WHERE token_hash = ?1`,
      )
      .bind(access.hash, refresh.hash, after(REFRESH)),
    db
      .prepare(
        `UPDATE ai_tokens SET used_at = ?2, expires_at = ?3
         WHERE token_hash = ?4 AND used_at IS NULL AND EXISTS (SELECT 1 FROM ai_tokens WHERE token_hash = ?1)`,
      )
      .bind(access.hash, after(0), after(GRACE), old),
    db
      .prepare(
        `UPDATE sessions SET expires_at = ?2 WHERE id = (SELECT session_id FROM ai_tokens WHERE token_hash = ?1)`,
      )
      .bind(access.hash, after(REFRESH)),
  ]);
  if (created!.meta.changes === 0) return null;
  return {
    access_token: access.token,
    token_type: 'Bearer',
    expires_in: Math.floor(lifetime / 1000),
    refresh_token: refresh.token,
    scope: permission === 'write' ? 'read write' : 'read',
  };
}

interface Code {
  code: string;
  clientId: string;
  verifier: string;
  redirectUri: string | undefined;
}

export async function exchangeCode(
  env: Env,
  { code, clientId, verifier, redirectUri }: Code,
): Promise<Tokens> {
  const held = await requireHeld(env.DB, 'code', code, clientId);
  const asked = JSON.parse(held.request!) as Asked;
  if (
    !isEqual(await hashSecret(verifier), asked.challenge) ||
    (redirectUri ?? asked.redirectUri) !== asked.redirectUri
  ) {
    throw new OAuthError('invalid_grant', 'code_verifier or redirect_uri does not fit the code');
  }
  const tokens = held.usedAt ? null : await exchange(env, code, held);
  if (tokens) return tokens;
  // Two have the same code, and nobody can say who is the right one.
  await deleteSession(env.DB, held.sessionId);
  throw new OAuthError('invalid_grant', 'The code was used twice. Ask the user again');
}

export async function renew(
  env: Env,
  { refreshToken, clientId }: { refreshToken: string; clientId: string },
): Promise<Tokens> {
  const held = await requireHeld(env.DB, 'refresh', refreshToken, clientId);
  const tokens = await exchange(env, refreshToken, held);
  if (tokens) return tokens;
  throw new OAuthError(
    'temporarily_unavailable',
    'This connection was renewed too often within an hour. Try again later',
    'too_many_attempts',
    { 'Retry-After': '600' },
  );
}

/** Ends the connection to which something valid belongs. What is not valid has ended already. */
export async function endConnection(
  db: D1Database,
  token: string,
  clientId: string | undefined,
): Promise<void> {
  const held = await find(db, token);
  if (!held) return;
  if (clientId !== undefined && clientId !== held.clientId) {
    throw new OAuthError('invalid_client', 'This belongs to another AI');
  }
  await deleteSession(db, held.sessionId);
}
