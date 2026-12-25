import { createRoute, z } from '@hono/zod-openapi';
import {
  changePasswordSchema,
  newKeySchema,
  newPasswordSchema,
  signInSchema,
  type AccessEntry,
  type AccountStatus,
} from '@/contract';
import { ApiError } from '../http/errors';
import { answers, body, createRouter, described } from '../http/router';
import {
  readSession,
  removeCookie,
  requireBrowser,
  requireOwnOrigin,
  requireSession,
  sendCookie,
} from './access';
import { clientOf, forgetFailures, noteFailure, requireFewAttempts } from './attempts';
import { isProofOf, readCredentials, replacePassword, setFirstPassword } from './password';
import {
  createSession,
  deleteOtherBrowsers,
  deleteSession,
  describeBrowser,
  listSessions,
} from './sessions';

const tags = ['Account'];
const done = z.object({ done: z.literal(true) });
const status = described<AccountStatus>('Whether somebody is signed in, and how to do that');

/** Fails when the proof is wrong, and after too many of those also when it is right. */
async function checkPassword(db: D1Database, headers: Headers, proof: string): Promise<void> {
  const client = clientOf(headers);
  await requireFewAttempts(db, client);
  const credentials = await readCredentials(db);
  if (!credentials) throw new ApiError('setup_required', 'There is no password yet');
  if (!(await isProofOf(proof, credentials))) {
    await noteFailure(db, client);
    throw new ApiError('wrong_password', 'The password is not correct');
  }
  await forgetFailures(db, client);
}

/** Signing in and out. These routes can be used by everybody. */
export const signInRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/account',
      tags,
      summary: 'Whether somebody is signed in, and how the proof of the password is made',
      security: [],
      responses: answers(status, 'The state of the account'),
    }),
    async (c) => {
      const credentials = await readCredentials(c.env.DB);
      const { ENVIRONMENT: environment } = c.env;
      return c.json(
        {
          isSignedIn: (await readSession(c)) !== null,
          password: credentials && {
            salt: credentials.salt,
            iterations: credentials.iterations,
          },
          canSetUp: !credentials && environment === 'local',
          environment,
        },
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/account/sign-in',
      tags,
      summary: 'Signs in with the password. Programs use a key instead',
      security: [],
      request: { body: body(signInSchema) },
      responses: answers(done, 'Signed in. The answer sets a cookie'),
    }),
    async (c) => {
      requireOwnOrigin(c);
      await checkPassword(c.env.DB, c.req.raw.headers, c.req.valid('json').proof);
      const name = describeBrowser(c.req.header('User-Agent'));
      sendCookie(c, (await createSession(c.env.DB, 'browser', name)).token);
      return c.json({ done: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/account/set-up',
      tags,
      summary: 'Chooses the first password. Only on a local server that has none',
      security: [],
      request: { body: body(newPasswordSchema) },
      responses: answers(done, 'The password is set, and this browser is signed in'),
    }),
    async (c) => {
      requireOwnOrigin(c);
      // Otherwise whoever finds the address first would own it.
      if (c.env.ENVIRONMENT !== 'local') {
        throw new ApiError('forbidden', 'The first password is set with the tools of the project');
      }
      await setFirstPassword(c.env.DB, c.req.valid('json'));
      const name = describeBrowser(c.req.header('User-Agent'));
      sendCookie(c, (await createSession(c.env.DB, 'browser', name)).token);
      return c.json({ done: true as const }, 200);
    },
  );

/** Everything that decides who has access. */
export const accountRoutes = createRouter();
accountRoutes.use('/account/*', requireSession, requireBrowser);
accountRoutes
  .openapi(
    createRoute({
      method: 'post',
      path: '/account/sign-out',
      tags,
      summary: 'Ends the session of this browser',
      responses: answers(done, 'Signed out'),
    }),
    async (c) => {
      await deleteSession(c.env.DB, c.get('session').id);
      removeCookie(c);
      return c.json({ done: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/account/password',
      tags,
      summary: 'Changes the password and signs out all other browsers',
      request: { body: body(changePasswordSchema) },
      responses: answers(done, 'The new password is valid'),
    }),
    async (c) => {
      const { current, next } = c.req.valid('json');
      await checkPassword(c.env.DB, c.req.raw.headers, current);
      await c.env.DB.batch([
        await replacePassword(c.env.DB, next),
        deleteOtherBrowsers(c.env.DB, c.get('session').id),
      ]);
      return c.json({ done: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/account/access',
      tags,
      summary: 'All browsers that are signed in, and all keys',
      responses: answers(
        z.object({ entries: z.array(described<AccessEntry>('A browser or a key')) }),
        'Who has access, last used first',
      ),
    }),
    async (c) => {
      const sessions = await listSessions(c.env.DB);
      const entries = sessions.map(({ id, kind, name, createdAt, lastUsedAt }) => {
        const isCurrent = id === c.get('session').id;
        return { id, kind, name, createdAt, lastUsedAt, isCurrent };
      });
      return c.json({ entries }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/account/access/{id}',
      tags,
      summary: 'Signs out a browser, or takes back a key',
      request: { params: z.object({ id: z.string() }) },
      responses: answers(done, 'It has no access any more'),
    }),
    async (c) => {
      const isFound = await deleteSession(c.env.DB, c.req.valid('param').id);
      if (!isFound) throw new ApiError('not_found', 'This access does not exist any more');
      return c.json({ done: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/account/keys',
      tags,
      summary: 'Creates a key with which a program can do everything except managing access',
      request: { body: body(newKeySchema) },
      responses: answers(
        z.object({ key: z.string().meta({ description: 'Shown only this once' }) }),
        'The new key',
      ),
    }),
    async (c) => {
      const { token } = await createSession(c.env.DB, 'key', c.req.valid('json').name);
      return c.json({ key: token }, 200);
    },
  );
