import { OpenAPIHono, z, type createRoute } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { errorSchema } from '@/contract';
import type { Session } from '../auth/sessions';
import type { Env } from '../env';
import { ApiError } from './errors';

export interface AppEnv {
  Bindings: Env;
  Variables: { requestId: string; session: Session };
}

/** Every module makes one with its routes, and `app.ts` puts them together. */
export const createRouter = (): OpenAPIHono<AppEnv> =>
  new OpenAPIHono<AppEnv>({
    defaultHook: (result) => {
      if (result.success) return;
      // Several at once save a program from finding them one request after the other.
      const problems = result.error.issues
        .slice(0, 5)
        .map(({ path, message }) => `${[result.target, ...path].join('.')}: ${message}`);
      throw new ApiError('bad_request', problems.join('; '));
    },
  });

type Responses = Parameters<typeof createRoute>[0]['responses'];

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  description,
  content: { 'application/json': { schema } },
});

/** The responses of a route: the successful one, and errors, which all look the same. */
export const answers = <T extends z.ZodType>(schema: T, description: string) =>
  ({
    200: json(schema, description),
    default: json(errorSchema, 'Something went wrong. `error.code` says what'),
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
