import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import {
  API_PATH,
  currentSchemaVersion,
  DATA_VERSION_HEADER,
  type ErrorBody,
  type ErrorCode,
} from '@/contract';
import { requireSession } from './auth/access';
import { accountRoutes, signInRoutes } from './auth/routes';
import { fileRoutes } from './files/routes';
import { historyRoutes } from './history/routes';
import { ApiError, explainDatabaseError } from './http/errors';
import { requireSafeAddress, sendHeaders } from './http/protection';
import { createRouter, type AppEnv } from './http/router';
import { healthRoutes } from './maintenance/health';
import { settingsRoutes } from './settings/routes';
import { workspaceRoutes } from './workspaces/routes';

/** A tab that was opened before an update would store records in a form that is outdated. */
const requireCurrentApp = createMiddleware<AppEnv>(async (context, next) => {
  const version = context.req.header(DATA_VERSION_HEADER);
  if (version !== undefined && Number(version) !== currentSchemaVersion()) {
    throw new ApiError('outdated_app', 'HaoStudy was updated. This page has to be reloaded');
  }
  await next();
});

/** Something is wrong with the server or with a client. The others are part of daily life. */
const WORTH_LOGGING: readonly ErrorCode[] = [
  'bad_request',
  'refused',
  'inconsistent',
  'too_large',
  'too_many_attempts',
  'quota',
  'unavailable',
  'internal',
];

function handleError(error: Error, context: Context<AppEnv>): Response {
  const requestId = context.get('requestId');
  const known = error instanceof ApiError ? error : explainDatabaseError(error);
  if (!known || WORTH_LOGGING.includes(known.code)) {
    // Never the content of a request: it is the user's knowledge.
    const { method, path } = context.req;
    const code = known?.code ?? 'internal';
    const entry = { requestId, method, path, code, message: error.message };
    console.error(JSON.stringify(known ? entry : { ...entry, stack: error.stack }));
  }
  const { code, status, message, details, headers } =
    known ?? new ApiError('internal', 'Something unexpected happened on the server');
  const finished = details && 'json' in details ? details.json : null;
  const answer: ErrorBody = {
    error: { code, message, requestId, ...(finished ? {} : { details }) },
  };
  const text = JSON.stringify(answer);
  return context.body(finished ? `${text.slice(0, -2)},"details":${finished}}}` : text, status, {
    'Content-Type': 'application/json',
    ...headers,
  });
}

/**
 * The app has a router of its own, so every address is the same page. Except for files that do not exist (any more):
 * a browser that gets the page instead of a script would keep it in place of the script.
 */
const sendPage = createMiddleware<AppEnv>(async (context, next) => {
  const { pathname, origin } = new URL(context.req.url);
  if (/^\/(api|assets|excalidraw)\//.test(pathname)) return next();
  return context.env.ASSETS.fetch(new Request(`${origin}/`, context.req.raw));
});

export function createApp() {
  const api = createRouter();
  api.route('/', healthRoutes);
  api.doc31('/openapi.json', {
    openapi: '3.1.0',
    info: {
      title: 'HaoStudy',
      version: String(currentSchemaVersion()),
      description:
        'Everything the app can do. Programs send a key from Settings, Account as "Authorization: Bearer hsk_…".',
    },
    servers: [{ url: API_PATH }],
    security: [{ key: [] }],
  });
  api.openAPIRegistry.registerComponent('securitySchemes', 'key', {
    type: 'http',
    scheme: 'bearer',
  });
  api.route('/', signInRoutes);
  api.route('/', accountRoutes);

  // Whatever is added below needs somebody who has signed in.
  api.use(requireSession, requireCurrentApp);
  api.route('/', workspaceRoutes);
  api.route('/', historyRoutes);
  api.route('/', fileRoutes);
  api.route('/', settingsRoutes);

  const app = createRouter();
  app.get('*', sendPage);
  app.use(sendHeaders, requireSafeAddress);
  app.route(API_PATH, api);
  app.onError(handleError);
  app.notFound(() => {
    throw new ApiError('not_found', 'There is nothing at this address');
  });
  return app;
}
