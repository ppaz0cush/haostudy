import { createMiddleware } from 'hono/factory';
import { ApiError } from './errors';
import type { AppEnv } from './router';

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id, MCP-Protocol-Version',
};
const ANSWER_TO_BROWSERS = {
  ...HEADERS,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID',
  'Access-Control-Max-Age': '86400',
};

/**
 * For the addresses that AIs use. Most of them ask from a server of their own, and some from their page in the browser. That is no danger on the
 * website: cookies count for nothing here, so another page can only do what it could do without a browser. On the user's own computer it is one,
 * because every website that he opens could talk to it, so there only the app itself may ask, and programs, which name no origin.
 */
export const allowOtherOrigins = createMiddleware<AppEnv>(async (context, next) => {
  const origin = context.req.header('Origin');
  const isOwn = origin === undefined || origin === new URL(context.req.url).origin;
  if (!isOwn && context.env.ENVIRONMENT !== 'production') {
    throw new ApiError('forbidden', 'Other websites cannot use HaoStudy on this computer');
  }
  if (context.req.method === 'OPTIONS') return context.body(null, 204, ANSWER_TO_BROWSERS);
  await next();
  for (const [name, value] of Object.entries(HEADERS)) context.res.headers.set(name, value);
});
