import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { Context } from 'hono';
import { SESSION_HEADER } from '@/contract';
import { ApiError } from '../http/errors';
import type { AppEnv } from '../http/router';
import { findSession, type Session } from './sessions';

const YEAR = 365 * 24 * 60 * 60;
/** So many characters of a token are in the cookie of a local server, and almost as many in the page. */
const HALF = 22;

export const isSecure = (context: Context) => new URL(context.req.url).protocol === 'https:';

function cookieName(context: Context): string {
  // With this prefix, browsers make sure that no other website or subdomain can set the cookie.
  if (isSecure(context)) return '__Host-haostudy_session';
  // Two servers on the same computer would overwrite the cookie of each other.
  const { port } = new URL(context.req.url);
  return port ? `haostudy_session_${port}` : 'haostudy_session';
}

/**
 * Gives a browser its session. No script can read the cookie, and no other website can make the browser send it.
 *
 * But browsers send the cookie of a local server to every other server on the computer, because they do not look at the
 * port. So the cookie has only one half of the token there. The page keeps the other one where only its own address can
 * read it, and sends it along with every request. In production, nobody else can have the address, and the cookie is enough.
 */
export function sendSession(context: Context, token: string): { done: true; half: string | null } {
  const isWhole = isSecure(context);
  setCookie(context, cookieName(context), isWhole ? token : token.slice(0, HALF), {
    path: '/',
    httpOnly: true,
    secure: isSecure(context),
    sameSite: 'Strict',
    // The session itself decides when it ends.
    maxAge: YEAR,
  });
  return { done: true, half: isWhole ? null : token.slice(HALF) };
}

export const removeCookie = (context: Context): void =>
  void deleteCookie(context, cookieName(context), { path: '/', secure: isSecure(context) });

const bearerOf = (context: Context): string | undefined =>
  /^Bearer (\S+)$/i.exec(context.req.header('Authorization') ?? '')?.[1];

/** Who sends the request; null when nobody has signed in. */
export async function readSession(context: Context<AppEnv>): Promise<Session | null> {
  const key = bearerOf(context);
  const cookie = getCookie(context, cookieName(context));
  const token = key ?? (cookie && cookie + (context.req.header(SESSION_HEADER) ?? ''));
  const session = token ? await findSession(context.env.DB, token) : null;
  // A key in a cookie, or the other way round, is no mistake that anybody makes by accident.
  return session?.kind === (key ? 'key' : 'browser') ? session : null;
}

/**
 * Who asks at the address for AIs: one that the user has connected, or a program with a key. What an AI has got for that
 * address is valid nowhere else, and what a browser sends on its own counts for nothing there.
 */
export async function readAiSession(context: Context<AppEnv>): Promise<Session | null> {
  const token = bearerOf(context);
  const session = token ? await findSession(context.env.DB, token) : null;
  return session?.kind === 'browser' ? null : session;
}

const READING = ['GET', 'HEAD', 'OPTIONS'];

/**
 * Browsers send the cookie on their own, so a page of somebody else could try to use it. SameSite prevents that for other
 * websites, but not for the neighbors of this one: what is at another name below the same domain, such as the public pages of
 * Render, is the same "site" for a browser. So this is the second lock: everything has to come from a page of this app.
 */
export function requireOwnOrigin(context: Context): void {
  const origin = context.req.header('Origin');
  const isOwn = origin === new URL(context.req.url).origin;
  // Browsers name no origin for most of what they only read, and say this instead. "none" is an address that somebody has typed.
  const site = context.req.header('Sec-Fetch-Site');
  const isReadHere = site ? ['same-origin', 'none'].includes(site) : isOwn || origin === undefined;
  if (READING.includes(context.req.method) ? !isReadHere : !isOwn) {
    throw new ApiError('forbidden', 'This request does not come from HaoStudy');
  }
}

/** Everything behind this needs somebody who has signed in, or a key. */
export const requireSession = createMiddleware<AppEnv>(async (context, next) => {
  const session = await readSession(context);
  if (!session) {
    throw new ApiError(
      'signed_out',
      'You are not signed in. A program needs a key and sends it as "Authorization: Bearer hsk_…". The user creates one in the app under Settings, AI access',
    );
  }
  if (session.kind === 'browser') requireOwnOrigin(context);
  // Here and not in the routes, so that none can forget it.
  if (session.permission === 'read' && !READING.includes(context.req.method)) {
    throw new ApiError(
      'forbidden',
      `“${session.name}” may only read. The user can change that in the app under Settings, AI access`,
    );
  }
  context.set('session', session);
  await next();
});

/**
 * For what decides who has access, and for what cannot be undone. A program with a key must not be able to lock the user
 * out or to destroy anything for good, even if somebody has hidden instructions in a text that it reads.
 */
export const requireBrowser = createMiddleware<AppEnv>(async (context, next) => {
  if (context.get('session').kind !== 'browser') {
    throw new ApiError(
      'forbidden',
      'Only somebody who has signed in with the password can do this',
    );
  }
  await next();
});

/**
 * What the user has practiced is a record of what he knew at that time, and it decides what he practices next. So only he corrects it, and
 * a key that is older than this rule, which has to go on working as it did.
 */
export const requireOwnPractice = createMiddleware<AppEnv>(async (context, next) => {
  if (!context.get('session').mayCorrectPractice) {
    throw new ApiError(
      'forbidden',
      'Practice from the past can be read, but only the user can change it, in the app',
    );
  }
  await next();
});

/** How the names of all begin who are no browser. The history keeps what was there before them for longer. */
const PREFIXES = { browser: '', key: 'key: ', ai: 'AI: ' } as const;

/** Names who makes a change, for the history. */
export const actorOf = ({ kind, name }: Session): string => PREFIXES[kind] + name;

/** Whether it was the user himself, in a browser. */
export const isUser = (actor: string): boolean =>
  !actor.startsWith(PREFIXES.key) && !actor.startsWith(PREFIXES.ai);
