import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ErrorCode } from '@/contract';

const STATUS: Record<ErrorCode, ContentfulStatusCode> = {
  bad_request: 400,
  signed_out: 401,
  wrong_password: 403,
  setup_required: 403,
  forbidden: 403,
  not_found: 404,
  behind: 409,
  workspace_replaced: 409,
  changed_meanwhile: 412,
  version_required: 428,
  loses_formatting: 422,
  outdated_app: 409,
  refused: 422,
  inconsistent: 422,
  link_taken: 409,
  too_large: 413,
  too_many_attempts: 429,
  quota: 503,
  storage_full: 507,
  unavailable: 503,
  internal: 500,
};

/** Something that the client should know. Its message is shown to the user. */
export class ApiError extends Error {
  override name = 'ApiError';
  readonly code: ErrorCode;
  /** For programs: an object, or JSON that is finished already. */
  readonly details: object | { json: string } | undefined;
  readonly headers: Record<string, string>;

  constructor(
    code: ErrorCode,
    message: string,
    details?: object | { json: string },
    headers: Record<string, string> = {},
  ) {
    super(message);
    this.code = code;
    this.details = details;
    this.headers = headers;
  }

  get status(): ContentfulStatusCode {
    return STATUS[this.code];
  }
}

const QUOTA =
  'The free plan of Cloudflare allows a certain amount per day, and today’s is used up. It starts again at midnight UTC';

/** Parts of the messages that D1 documents, and what they mean for the user. */
const DATABASE_ERRORS: readonly [part: string, code: ErrorCode, message: string][] = [
  ['daily row', 'quota', QUOTA],
  ['Exceeded maximum DB size', 'storage_full', 'The database is full'],
  [
    'maximum account storage limit',
    'storage_full',
    'The storage of the Cloudflare account is full',
  ],
  ['FOREIGN KEY constraint', 'inconsistent', 'It refers to something that does not exist'],
  ['UNIQUE constraint failed: render_pages.link', 'link_taken', 'Another page has this link'],
  ['UNIQUE constraint failed: public_links.link', 'link_taken', 'Another page has this link'],
  ['UNIQUE constraint', 'inconsistent', 'It exists already'],
  // `goOn` in activity/notes.ts
  [
    'constraint failed: ai_jobs.changed_at',
    'refused',
    'This was not saved, because the user has undone this job in the meantime. Ask him whether to go on. If so, send it again: that begins a new job',
  ],
  ['constraint failed', 'inconsistent', 'It does not follow a rule of the database'],
  ['cannot store', 'inconsistent', 'A value has the wrong type'],
  ['too big', 'too_large', 'It is too large for the database'],
  ['Network connection lost', 'unavailable', 'The database is not reachable at the moment'],
  ['object to be reset', 'unavailable', 'The database is not reachable at the moment'],
  ['code was updated', 'unavailable', 'The database is not reachable at the moment'],
  ['transient issue', 'unavailable', 'The database is not reachable at the moment'],
  ['overloaded', 'unavailable', 'The database is busy'],
  // All that the database on the user's own computer says when it cannot write.
  [
    'internal error; reference',
    'internal',
    'The database did not work. The disk of the computer may be full',
  ],
];

/** What to tell the client about an error of the database; null when that is not known. */
export function explainDatabaseError(error: unknown): ApiError | null {
  const text = error instanceof Error ? error.message : String(error);
  const known = DATABASE_ERRORS.find(([part]) => text.includes(part));
  return known ? new ApiError(known[1], known[2]) : null;
}

/** Something is wrong with the server or with a client. The others are part of daily life. */
const WORTH_LOGGING: ReadonlySet<ErrorCode> = new Set([
  'bad_request',
  'refused',
  'inconsistent',
  'too_large',
  'too_many_attempts',
  'quota',
  'storage_full',
  'unavailable',
  'internal',
]);

/**
 * Notes a failure where whoever repairs HaoStudy looks first. `about` says what was asked for, but never with which content: that is the
 * user's knowledge.
 */
export function logFailure(
  { message, stack }: Error,
  about: object,
  { refusal, known }: { refusal: ApiError | null; known: ApiError | null },
): void {
  const code = known?.code ?? 'internal';
  if (!WORTH_LOGGING.has(code)) return;
  // What the server refuses on purpose explains itself. For everything else, only the stack says where it is from.
  console.error(JSON.stringify({ ...about, code, message, ...(!refusal && { stack }) }));
}

/** The framework refuses some requests before a route sees them, and does not say what to do differently. */
export function explainRefusal(error: unknown): ApiError | null {
  if (!(error instanceof HTTPException)) return null;
  return error.status === 415
    ? new ApiError(
        'bad_request',
        'header.Content-Type: the body has to be JSON, with "Content-Type: application/json"',
      )
    : new ApiError('bad_request', `body: ${error.message}`);
}
