import {
  API_PATH,
  currentSchemaVersion,
  DATA_VERSION_HEADER,
  SESSION_HEADER,
  type ErrorBody,
  type ErrorCode,
} from '@/contract';
import {
  OutdatedAppError,
  ServerFailureError,
  SignedOutError,
  UnsuitableBatchError,
  WorkspaceReplacedError,
} from '../gateway/types';

const MINUTE = 60_000;
/** Longer than any answer takes. Without a limit, a connection that is lost would stop saving forever. */
const TIMEOUT = MINUTE;
const FILE_TIMEOUT = 10 * MINUTE;
/** Browsers finish requests of up to 64 KB after the page was closed, if they are told to. */
const MAX_KEEPALIVE = 60_000;

/** Something that the server has refused for a reason that it names. */
export class RequestError extends Error {
  override name = 'RequestError';
  readonly code: ErrorCode;
  readonly details: unknown;
  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

interface Options {
  /** What comes before the path of the API. The app is on the same address, so it only says which workspace it means. */
  origin?: string;
  headers?: Record<string, string>;
  /** The half of the session that the page keeps (`SESSION_HEADER`). Asked every time, because another tab can sign in. */
  readHalf?: () => string | null;
  fetch?: typeof fetch;
  /** Called when nothing works any more until the user signs in or reloads the page. `sentAt` as in `performance.now`. */
  onBlocked?: (error: SignedOutError | OutdatedAppError, sentAt: number) => void;
}

export interface Connection {
  get: <T>(path: string, timeout?: number) => Promise<T>;
  send: <T>(
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ) => Promise<T>;
  getFile: (path: string) => Promise<Blob>;
  putFile: (path: string, content: Blob) => Promise<void>;
}

/** Talks to the server and explains what goes wrong. It knows nothing about the data. */
export function createConnection({
  origin = '',
  headers = {},
  readHalf = () => null,
  fetch: request = (...args) => fetch(...args),
  onBlocked,
}: Options = {}): Connection {
  const send = async (
    method: string,
    path: string,
    { body, type, timeout = TIMEOUT }: { body?: string | Blob; type?: string; timeout?: number },
  ): Promise<Response> => {
    const isClosing =
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden' &&
      typeof body === 'string' &&
      body.length < MAX_KEEPALIVE;
    const sentAt = performance.now();
    const half = readHalf();
    let response: Response;
    try {
      response = await request(`${origin}${API_PATH}${path}`, {
        method,
        headers: {
          [DATA_VERSION_HEADER]: String(currentSchemaVersion()),
          ...(type ? { 'Content-Type': type } : {}),
          ...(half ? { [SESSION_HEADER]: half } : {}),
          ...headers,
        },
        body: body ?? null,
        signal: AbortSignal.timeout(timeout),
        ...(isClosing ? { keepalive: true } : {}),
      });
    } catch (error) {
      throw new Error('The server is not reachable', { cause: error });
    }
    if (response.ok) return response;
    const error = await explain(response);
    if (error instanceof SignedOutError || error instanceof OutdatedAppError) {
      onBlocked?.(error, sentAt);
    }
    throw error;
  };
  const parse = async <T>(response: Response): Promise<T> => {
    try {
      return (await response.json()) as T;
    } catch (error) {
      throw new Error('The answer of the server did not arrive completely', { cause: error });
    }
  };
  return {
    get: async (path, timeout) => parse(await send('GET', path, { timeout })),
    send: async (method, path, body) =>
      parse(
        await send(
          method,
          path,
          body === undefined ? {} : { body: JSON.stringify(body), type: 'application/json' },
        ),
      ),
    getFile: async (path) => {
      const response = await send('GET', path, { timeout: FILE_TIMEOUT });
      return response.blob();
    },
    putFile: async (path, content) => {
      const type = 'application/octet-stream';
      await send('PUT', path, { body: content, type, timeout: FILE_TIMEOUT });
    },
  };
}

async function explain(response: Response): Promise<Error> {
  const text = await response.text().catch(() => '');
  const error = readError(text);
  if (!error) return explainPlatform(response.status, text);
  switch (error.code) {
    case 'signed_out':
      return new SignedOutError();
    case 'workspace_replaced':
      return new WorkspaceReplacedError();
    case 'outdated_app':
      return new OutdatedAppError();
    case 'bad_request':
    case 'inconsistent':
    case 'too_large':
      return new UnsuitableBatchError(error.message);
    case 'internal':
      return new ServerFailureError(error.message);
    default:
      return new RequestError(error.code, error.message, error.details);
  }
}

function readError(text: string): ErrorBody['error'] | null {
  try {
    const { error } = JSON.parse(text) as Partial<ErrorBody>;
    return error?.code ? error : null;
  } catch {
    return null;
  }
}

/** Answers that come from Cloudflare itself, because the server could not even start or was stopped. */
function explainPlatform(status: number, text: string): Error {
  if (status === 429 || /\b1027\b/.test(text)) {
    return new RequestError(
      'quota',
      'The free plan of Cloudflare allows a certain number of requests per day, and today’s are used up. It starts again at midnight UTC',
    );
  }
  // 1101: it has crashed. 1102: it needed more time than the plan allows, maybe because of what it was sent.
  if (/\b110[12]\b/.test(text)) return new ServerFailureError('The server could not finish this');
  return new Error(`The server is not available at the moment (${status})`);
}
