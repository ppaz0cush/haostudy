import { OpenAPIHono, z, type createRoute } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { errorSchema } from '@/contract';
import type { Session } from '../auth/sessions';
import type { Env } from '../env';
import { ApiError } from './errors';
import { named } from './schemas';

export interface AppEnv {
  Bindings: Env;
  Variables: { requestId: string; session: Session };
}

/** The parts of a request as the OpenAPI document calls them. */
const PARTS: Record<string, string> = { json: 'body', param: 'path' };

function describe(target: string, issue: z.core.$ZodIssue): string {
  const part = PARTS[target] ?? target;
  if (issue.code === 'unrecognized_keys') {
    const names = issue.keys.map((key) => [part, ...issue.path, key].join('.'));
    return `${names.join(', ')}: there is no such field, see /api/v1/openapi.json`;
  }
  return `${[part, ...issue.path].join('.')}: ${issue.message}`;
}

/** Every module makes one with its routes, and `app.ts` puts them together. */
export const createRouter = (
  options: ConstructorParameters<typeof OpenAPIHono<AppEnv>>[0] = {},
): OpenAPIHono<AppEnv> =>
  new OpenAPIHono<AppEnv>({
    ...options,
    defaultHook: (result) => {
      if (result.success) return;
      // Several at once save a program from finding them one request after the other.
      const problems = result.error.issues
        .slice(0, 5)
        .map((issue) => describe(result.target, issue));
      throw new ApiError('bad_request', problems.join('; '));
    },
  });

const errorAnswer = named(
  'Error',
  errorSchema.meta({ description: 'Why nothing was done, and what to do differently' }),
  {
    error: {
      code: 'not_found',
      message: 'There is no concept "cpt_cache". GET /search finds things by their words',
      requestId: '0b8f6d0e-6f0a-4c7e-9a43-2f6b1d1c9e55',
    },
  },
);

type Responses = Parameters<typeof createRoute>[0]['responses'];

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});

/** The responses of a route: the successful one, and errors, which all look the same. */
export const answers = <T extends z.ZodType>(schema: T, description: string) =>
  ({
    200: json(schema, description),
    default: json(errorAnswer, 'It did not work'),
  }) satisfies Responses;

export const body = <T extends z.ZodType>(schema: T) => ({
  required: true,
  content: { 'application/json': { schema } },
});

/** For types that only the compiler knows. The document describes them as an object. */
export const described = <T>(description: string): z.ZodType<T> =>
  z.any().meta({ description, type: 'object' });

/** Sends JSON that the database has made. The type is for the reader; nothing checks it. */
export const sendJson = (context: Context, text: string): never =>
  context.body(text, 200, { 'Content-Type': 'application/json' }) as never;
