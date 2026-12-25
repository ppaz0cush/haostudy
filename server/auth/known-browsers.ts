import { getCookie, setCookie } from 'hono/cookie';
import type { Context } from 'hono';
import { toBase64Url } from '@/contract';
import { nowIso } from '@/domain';
import type { AppEnv } from '../http/router';
import { isSecure } from './access';
import { clientOf, type Client } from './attempts';
import { hashSecret } from './password';

/** Browsers keep no cookie for longer. */
const KEPT_FOR = 400 * 24 * 60 * 60;

/**
 * After a certain number of wrong passwords, the server refuses all others for a while, so anybody could keep the user
 * out. That is why a browser gets a second cookie with its first sign-in, and keeps it when it is signed out. It gives no
 * access to anything, but wrong passwords from elsewhere do not count there.
 */
const cookieName = (context: Context) =>
  isSecure(context) ? '__Host-haostudy_known' : 'haostudy_known';

/** The hash of the token of a browser that is known; null for all others. */
async function findKnownBrowser(context: Context<AppEnv>): Promise<string | null> {
  const token = getCookie(context, cookieName(context));
  if (!token) return null;
  return context.env.DB.prepare(
    'SELECT token_hash FROM known_browsers WHERE token_hash = ?1 AND expires_at > ?2',
  )
    .bind(await hashSecret(token), nowIso())
    .first<string>('token_hash');
}

/** Who tries to sign in. */
export async function identifyClient(context: Context<AppEnv>): Promise<Client> {
  const known = await findKnownBrowser(context);
  return known
    ? { id: known, isKnown: true }
    : { id: clientOf(context.req.raw.headers), isKnown: false };
}

/** Called when somebody has signed in. */
export async function rememberBrowser(context: Context<AppEnv>): Promise<void> {
  const known = await findKnownBrowser(context);
  const token = known
    ? getCookie(context, cookieName(context))!
    : toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const { DB: db } = context.env;
  await db.batch([
    db.prepare('DELETE FROM known_browsers WHERE expires_at <= ?1').bind(nowIso()),
    db
      .prepare(
        `INSERT INTO known_browsers (token_hash, expires_at) VALUES (?1, ?2)
         ON CONFLICT (token_hash) DO UPDATE SET expires_at = excluded.expires_at`,
      )
      .bind(
        known ?? (await hashSecret(token)),
        new Date(Date.now() + KEPT_FOR * 1000).toISOString(),
      ),
  ]);
  setCookie(context, cookieName(context), token, {
    path: '/',
    httpOnly: true,
    secure: isSecure(context),
    sameSite: 'Strict',
    maxAge: KEPT_FOR,
  });
}
