import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { Context } from 'hono';
import { ApiError } from '../http/errors';
import type { AppEnv } from '../http/router';
import { findSession, type Session } from './sessions';

const YEAR = 365 * 24 * 60 * 60;
const isSecure = (context: Context) => new URL(context.req.url).protocol === 'https:';
/** With this prefix, browsers make sure that no other website or subdomain can set the cookie. */
const cookieName = (context: Context) =>
  isSecure(context) ? '__Host-haostudy_session' : 'haostudy_session';

/** No script can read the cookie, and no other website can make the browser send it. */
export function sendCookie(context: Context, token: string): void {
  setCookie(context, cookieName(context), token, {
    path: '/',
    httpOnly: true,
    secure: isSecure(context),
    sameSite: 'Strict',
    // The session itself decides when it ends.
    maxAge: YEAR,
  });
}

export const removeCookie = (context: Context): void =>
  void deleteCookie(context, cookieName(context), { path: '/', secure: isSecure(context) });

/** Who sends the request; null when nobody has signed in. */
export async function readSession(context: Context<AppEnv>): Promise<Session | null> {
  const [, key] = /^Bearer (\S+)$/i.exec(context.req.header('Authorization') ?? '') ?? [];
  const token = key ?? getCookie(context, cookieName(context));
  const session = token ? await findSession(context.env.DB, token) : null;
  // A key in a cookie, or the other way round, is no mistake that anybody makes by accident.
  return session?.kind === (key ? 'key' : 'browser') ? session : null;
}

const READING = ['GET', 'HEAD', 'OPTIONS'];

/**
 * Browsers send the cookie on their own, so a page of somebody else could try to use it. SameSite prevents that,
 * and this is the second lock: whatever changes something has to come from a page of this app.
 */
export function requireOwnOrigin(context: Context): void {
  if (READING.includes(context.req.method)) return;
  const origin = context.req.header('Origin');
  if (origin !== new URL(context.req.url).origin) {
    throw new ApiError('forbidden', 'This request does not come from HaoStudy');
  }
}

/** Everything behind this needs somebody who has signed in, or a key. */
export const requireSession = createMiddleware<AppEnv>(async (context, next) => {
  const session = await readSession(context);
  if (!session) {
    throw new ApiError(
      'signed_out',
      'You are not signed in. A program needs a key and sends it as "Authorization: Bearer hsk_…". The user creates one in the app under Settings, Account',
    );
  }
  if (session.kind === 'browser') requireOwnOrigin(context);
  context.set('session', session);
  await next();
});

/** For what decides who has access. A program with a key must not be able to lock the user out. */
export const requireBrowser = createMiddleware<AppEnv>(async (context, next) => {
  if (context.get('session').kind !== 'browser') {
    throw new ApiError(
      'forbidden',
      'Only somebody who has signed in with the password can do this',
    );
  }
  await next();
});

/** Names who makes a change, for the history. */
export const actorOf = ({ kind, name }: Session): string =>
  kind === 'key' ? `key: ${name}` : name;
