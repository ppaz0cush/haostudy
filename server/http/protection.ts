import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';
import { ApiError } from './errors';
import type { AppEnv } from './router';

/** What browsers may do with an answer of the server. For the page and its files, see `public/_headers`. */
const HEADERS = {
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
};

/** Files have stricter or looser rules of their own. */
const DEFAULTS = {
  // Everything here belongs to one person.
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

export const sendHeaders = createMiddleware<AppEnv>(async (context, next) => {
  context.set('requestId', crypto.randomUUID());
  await next();
  const { headers } = context.res;
  headers.set('X-Request-Id', context.get('requestId'));
  for (const [name, value] of Object.entries(HEADERS)) headers.set(name, value);
  for (const [name, value] of Object.entries(DEFAULTS)) {
    if (!headers.has(name)) headers.set(name, value);
  }
});

const THIS_COMPUTER = ['localhost', '127.0.0.1', '[::1]'];

/**
 * A local server lets whoever comes first choose the password, so it must not answer when somebody makes it reachable
 * for others. This also stops websites that pretend to be on this computer (DNS rebinding). And on the internet, the
 * password and the knowledge never travel without encryption.
 */
export const requireSafeAddress = createMiddleware<AppEnv>(async (context, next) => {
  const { hostname, protocol } = new URL(context.req.url);
  if (!THIS_COMPUTER.includes(hostname)) {
    if (context.env.ENVIRONMENT !== 'production') {
      throw new ApiError('forbidden', 'This server is only for the computer on which it runs');
    }
    if (protocol !== 'https:') {
      throw new ApiError('forbidden', 'HaoStudy needs an address that begins with https://');
    }
  }
  await next();
});

/** For what everybody can use without signing in: nothing that belongs there is longer. Measured before anything reads it. */
export const requireSmallBody = bodyLimit({
  maxSize: 16 * 1024,
  onError: () => {
    throw new ApiError('too_large', 'The request is too long');
  },
});
