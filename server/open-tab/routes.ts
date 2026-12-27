import { createMiddleware } from 'hono/factory';
import { OPEN_TAB_PATH } from '@/contract';
import { requireBrowser, requireSession } from '../auth/access';
import { ApiError } from '../http/errors';
import { createRouter, type AppEnv } from '../http/router';
import { keepConnection } from './tabs';

/** On the website, a tab and an AI reach different computers of Cloudflare, which know nothing of each other. */
const requireOwnComputer = createMiddleware<AppEnv>(async (c, next) => {
  if (c.env.ENVIRONMENT === 'production') {
    throw new ApiError('not_found', 'Only HaoStudy on the user’s own computer knows its open tabs');
  }
  await next();
});

const LASTS = 30_000;
/** Until when each ticket is valid. */
const tickets = new Map<string, number>();

/**
 * A browser cannot send the second half of the session (`SESSION_HEADER`) with a WebSocket. So the tab shows who it is with a request like every
 * other one, and gets a ticket for one connection.
 */
export const openTabRoutes = createRouter();
openTabRoutes.use(`${OPEN_TAB_PATH}/*`, requireOwnComputer);
openTabRoutes.post(OPEN_TAB_PATH, requireSession, requireBrowser, (c) => {
  const now = Date.now();
  for (const [ticket, until] of tickets) if (until < now) tickets.delete(ticket);
  const ticket = crypto.randomUUID();
  tickets.set(ticket, now + LASTS);
  return c.json({ ticket });
});
openTabRoutes.get(`${OPEN_TAB_PATH}/:ticket`, (c) => {
  const ticket = c.req.param('ticket');
  const isValid = (tickets.get(ticket) ?? 0) > Date.now();
  if (!isValid || c.req.header('Upgrade') !== 'websocket') {
    throw new ApiError('not_found', 'Only a tab of HaoStudy connects here, with a new ticket');
  }
  tickets.delete(ticket);
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  keepConnection(server);
  return new Response(null, { status: 101, webSocket: client });
});
