import { createRoute, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import {
  accessChangeSchema,
  changePasswordSchema,
  newKeySchema,
  newPasswordSchema,
  signInSchema,
  SESSION_HEADER,
  type AccessEntry,
  type AccountStatus,
} from '@/contract';
import { ApiError } from '../http/errors';
import { answers, body, createRouter, described, type AppEnv } from '../http/router';
import {
  readSession,
  removeCookie,
  requireBrowser,
  requireOwnOrigin,
  requireSession,
  sendSession,
} from './access';
import { countAttempt, forgetAttempts } from './attempts';
import { identifyClient, rememberBrowser } from './known-browsers';
import { isProofOf, readCredentials, replacePassword, setFirstPassword } from './password';
import {
  changePermission,
  createSession,
  deleteOtherBrowsers,
  deleteSession,
  describeBrowser,
  listSessions,
} from './sessions';

const tags = ['Account'];
const done = z.object({ done: z.literal(true) });
const signedIn = z.object({
  done: z.literal(true),
  half: z
    .string()
    .nullable()
    .meta({
      description: `On a local server, the cookie is not enough: this has to be sent with every request as ${SESSION_HEADER}`,
    }),
});
const status = described<AccountStatus>('Whether somebody is signed in, and how to do that');

/** Fails when the proof is wrong, and after too many of those also when it is right. */
async function checkPassword(c: Context<AppEnv>, proof: string): Promise<void> {
  const { DB: db } = c.env;
  const credentials = await readCredentials(db);
  if (!credentials) throw new ApiError('setup_required', 'There is no password yet');
  const client = await identifyClient(c);
  await countAttempt(db, client);
  if (!(await isProofOf(proof, credentials))) {
    throw new ApiError('wrong_password', 'The password is not correct');
  }
  await forgetAttempts(db, client);
}

async function startSession(c: Context<AppEnv>) {
  const name = describeBrowser(c.req.header('User-Agent'));
  const { token } = await createSession(c.env.DB, 'browser', name);
  await rememberBrowser(c);
  return sendSession(c, token);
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
      responses: answers(signedIn, 'Signed in. The answer sets a cookie'),
    }),
    async (c) => {
      requireOwnOrigin(c);
      await checkPassword(c, c.req.valid('json').proof);
      return c.json(await startSession(c), 200);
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
      responses: answers(signedIn, 'The password is set, and this browser is signed in'),
    }),
    async (c) => {
      requireOwnOrigin(c);
      // Otherwise whoever finds the address first would own it.
      if (c.env.ENVIRONMENT !== 'local') {
        throw new ApiError('forbidden', 'The first password is set with the tools of the project');
      }
      await setFirstPassword(c.env.DB, c.req.valid('json'));
      return c.json(await startSession(c), 200);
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
      // The browser keeps images for a year, so that they appear at once. Whoever uses it next must not find them.
      c.header('Clear-Site-Data', '"cache"');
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
      await checkPassword(c, current);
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
      summary: 'All browsers that are signed in, all keys, and all AIs that are connected',
      responses: answers(
        z.object({ entries: z.array(described<AccessEntry>('A browser, a key or an AI')) }),
        'Who has access, last used first',
      ),
    }),
    async (c) => {
      const sessions = await listSessions(c.env.DB);
      const entries = sessions.map(
        ({ id, kind, name, permission, address, createdAt, lastUsedAt }): AccessEntry => {
          const isCurrent = id === c.get('session').id;
          return { id, kind, name, permission, address, createdAt, lastUsedAt, isCurrent };
        },
      );
      return c.json({ entries }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/account/access/{id}',
      tags,
      summary: 'Changes what a key or an AI may do. Counts from its next request',
      request: { params: z.object({ id: z.string() }), body: body(accessChangeSchema) },
      responses: answers(done, 'It is changed'),
    }),
    async (c) => {
      const { permission } = c.req.valid('json');
      const isFound = await changePermission(c.env.DB, c.req.valid('param').id, permission);
      if (!isFound) throw new ApiError('not_found', 'This access does not exist any more');
      return c.json({ done: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/account/access/{id}',
      tags,
      summary: 'Signs out a browser, takes back a key, or disconnects an AI',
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
      summary:
        'Creates a key with which a program can do everything except for managing access and deleting for good',
      request: { body: body(newKeySchema) },
      responses: answers(
        z.object({ key: z.string().meta({ description: 'Shown only this once' }) }),
        'The new key',
      ),
    }),
    async (c) => {
      const { name, proof, permission } = c.req.valid('json');
      // Whoever finds an open browser could otherwise give himself access that lasts.
      await checkPassword(c, proof);
      const { token } = await createSession(c.env.DB, 'key', name, permission);
      return c.json({ key: token }, 200);
    },
  );
