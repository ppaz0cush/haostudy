import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { getPath } from 'hono/utils/url';
import { DRAFT_PATH, spaceAt } from '@/domain';
import {
  API_PATH,
  CONNECT_PATH,
  currentSchemaVersion,
  DATA_VERSION_HEADER,
  type ErrorBody,
  type ErrorCode,
} from '@/contract';
import { activityRoutes } from './activity/routes';
import { aiRoutes } from './ai/routes';
import { requireSession } from './auth/access';
import { accountRoutes, signInRoutes } from './auth/routes';
import { boardRoutes } from './boards/routes';
import { conceptRoutes } from './concepts/routes';
import { approvalRoutes } from './connect/approval';
import { toOAuthAnswer } from './connect/errors';
import { connectRoutes } from './connect/routes';
import { connectionRoutes } from './connections/routes';
import { documentRoutes } from './documents/routes';
import { drawingRoutes } from './drawings/routes';
import { fileRoutes } from './files/routes';
import { graphRoutes } from './graph/routes';
import { restoringRoutes } from './history/restoring/routes';
import { historyRoutes } from './history/routes';
import { ApiError, explainDatabaseError, explainRefusal } from './http/errors';
import { describeApi } from './http/openapi';
import { requireSafeAddress, sendHeaders } from './http/protection';
import { createRouter, type AppEnv } from './http/router';
import { backupRoutes } from './maintenance/backup';
import { healthRoutes } from './maintenance/health';
import { mentionRoutes } from './mentions/routes';
import { openTabRoutes } from './open-tab/routes';
import { overviewRoutes } from './overview/routes';
import { questionRoutes } from './questions/routes';
import { searchRoutes } from './search/routes';
import { settingsRoutes } from './settings/routes';
import { templateRoutes } from './templates/routes';
import { subpageRoutes } from './subpages/routes';
import { topicRoutes } from './topics/routes';
import { viewRoutes } from './views/routes';
import { inDraft } from './workspaces/draft';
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
  'storage_full',
  'unavailable',
  'internal',
];

function handleError(error: Error, context: Context<AppEnv>): Response {
  const requestId = context.get('requestId');
  const refusal = error instanceof ApiError ? error : explainRefusal(error);
  const known = refusal ?? explainDatabaseError(error);
  if (!known || WORTH_LOGGING.includes(known.code)) {
    // Never the content of a request: it is the user's knowledge.
    const { method, path } = context.req;
    const code = known?.code ?? 'internal';
    const entry = { requestId, method, path, code, message: error.message };
    // What the server refuses on purpose explains itself. For everything else, only the stack says where it is from.
    console.error(JSON.stringify(refusal ? entry : { ...entry, stack: error.stack }));
  }
  const explained =
    known ?? new ApiError('internal', 'Something unexpected happened on the server');
  if (context.req.path.startsWith('/oauth/')) return toOAuthAnswer(explained);
  const { code, status, message, details, headers } = explained;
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

/** What the server answers itself: the API, everything for AIs, and files that do not exist (any more). */
const NO_PAGE = /^\/((api|assets|excalidraw|oauth|\.well-known)\/|mcp$)/;

/**
 * The app has a router of its own, so every address is the same page. Except for some: a browser that gets the page instead of a
 * script would keep it in place of the script, and an AI that looks for the way to sign in would take it for an answer.
 */
const sendPage = createMiddleware<AppEnv>(async (context, next) => {
  const { path, url, raw } = context.req;
  if (NO_PAGE.test(path)) return next();
  const page = await context.env.ASSETS.fetch(new Request(`${new URL(url).origin}/`, raw));
  if (path !== CONNECT_PATH) return page;
  const answer = new Response(page.body, page);
  // An AI on the internet opens it in a small window and waits for that. With the policy of all other pages, the browser would cut the connection
  // between both, and the AI would believe that the user has closed the window.
  answer.headers.set('Cross-Origin-Opener-Policy', 'unsafe-none');
  return answer;
});

/** Draft has the same routes below a path of its own. A second table of them would take twice as long to prepare whenever the server starts. */
function routeOf(request: Request): string {
  const path = getPath(request);
  return path.startsWith(`${DRAFT_PATH}${API_PATH}/`) ? path.slice(DRAFT_PATH.length) : path;
}

/** From here on, a request about Draft knows nothing else. */
const chooseWorkspace = createMiddleware<AppEnv>(async (context, next) => {
  if (spaceAt(getPath(context.req.raw)) === 'draft') context.env = inDraft(context.env);
  await next();
});

export function createApp() {
  const api = createRouter();
  api.use(chooseWorkspace);
  api.route('/', healthRoutes);
  describeApi(api);
  api.route('/', signInRoutes);
  api.route('/', approvalRoutes);
  api.route('/', accountRoutes);
  api.route('/', openTabRoutes);

  // Whatever is added below needs somebody who has signed in.
  api.use(requireSession, requireCurrentApp);
  api.route('/', workspaceRoutes);
  api.route('/', historyRoutes);
  api.route('/', restoringRoutes);
  api.route('/', fileRoutes);
  api.route('/', overviewRoutes);
  api.route('/', viewRoutes);
  api.route('/', searchRoutes);
  api.route('/', topicRoutes);
  api.route('/', subpageRoutes);
  api.route('/', conceptRoutes);
  api.route('/', connectionRoutes);
  api.route('/', graphRoutes);
  api.route('/', mentionRoutes);
  api.route('/', boardRoutes);
  api.route('/', questionRoutes);
  api.route('/', documentRoutes);
  api.route('/', drawingRoutes);
  api.route('/', templateRoutes);
  api.route('/', settingsRoutes);
  api.route('/', activityRoutes);
  api.route('/', backupRoutes);

  const app = createRouter({ getPath: routeOf });
  app.get('*', sendPage);
  app.use(sendHeaders, requireSafeAddress);
  app.route(API_PATH, api);
  app.route('/', connectRoutes);
  app.route('/', aiRoutes);
  app.onError(handleError);
  app.notFound((c) => {
    throw new ApiError(
      'not_found',
      `There is no ${c.req.method} at this address. /api/v1/openapi.json lists everything there is`,
    );
  });
  return app;
}
