import { MCP_PATH } from '@/contract';
import { FIRST_SPACE } from '@/domain';
import { readAiSession } from '../auth/access';
import { challenge } from '../connect/metadata';
import { allowOtherOrigins } from '../http/cross-origin';
import { createRouter } from '../http/router';
import { answerAi } from './mcp';

/** The one address for all AIs. */
export const aiRoutes = createRouter();
aiRoutes.use(MCP_PATH, allowOtherOrigins);
aiRoutes.all(MCP_PATH, async (c) => {
  const { origin } = new URL(c.req.url);
  const session = await readAiSession(c);
  // Before anything else: an AI begins the sign-in only when it gets this answer, whatever it has asked for.
  if (!session) {
    return c.json({ error: 'invalid_token', error_description: 'Sign in to HaoStudy first' }, 401, {
      'WWW-Authenticate': challenge(origin, c.req.header('Authorization') !== undefined),
    });
  }
  if (c.req.method !== 'POST') return c.json({}, 405, { Allow: 'POST' });
  return answerAi(c.req.raw, { env: c.env, session, origin, space: FIRST_SPACE });
});
