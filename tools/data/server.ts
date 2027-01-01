import { join } from 'node:path';
import type { R2Bucket } from '@cloudflare/workers-types';
import { createConnection, type Connection } from '@/data/server/connection';
import { BASES, FIRST_SPACE, type Space } from '@/domain';
import { createSession } from '../../server/auth/sessions.ts';
import { REPOSITORY } from './folder.ts';
import type { Runtime } from './runtime.ts';

interface App {
  fetch: (request: Request, env: object) => Promise<Response>;
}

/**
 * The types of the server only exist in its own project, so it is loaded without them. This must happen now: nothing can
 * be loaded any more when a command runs (`tools/typescript.ts`).
 */
const { createApp } = (await import(/* @vite-ignore */ join(REPOSITORY, 'server/app.ts'))) as {
  createApp: () => App;
};

/** The storage wants to know the size before a file arrives, which a stream within Node cannot tell. */
const withKnownSizes = (files: R2Bucket): Pick<R2Bucket, 'get' | 'put'> => ({
  get: (...parameters: Parameters<R2Bucket['get']>) => files.get(...parameters),
  put: async (key: string, body: unknown, options?: object) =>
    files.put(key, await new Response(body as BodyInit).arrayBuffer(), options),
});

/** The server itself, without a port, on the data of a folder. Whatever the tools store has passed its checks. */
export function serve({ db, files }: Runtime): App['fetch'] {
  const app = createApp();
  return (request) =>
    app.fetch(request, { DB: db, FILES: withKnownSizes(files), ENVIRONMENT: 'local' });
}

/** Calls the server in the same way as the app does in this workspace. It signs in on its own and out again. */
export async function withServer<T>(
  runtime: Runtime,
  work: (connection: Connection) => Promise<T>,
  space: Space = FIRST_SPACE,
): Promise<T> {
  const answer = serve(runtime);
  // As a browser, because a program with a key may not replace all data.
  const { token } = await createSession(runtime.db, 'browser', 'Maintenance tools');
  try {
    return await work(
      createConnection({
        origin: `http://localhost${BASES[space].api}`,
        headers: { Cookie: `haostudy_session=${token}`, Origin: 'http://localhost' },
        fetch: async (input, init) => {
          const request = new Request(input, init);
          if (init?.body instanceof Blob) {
            // The size is known here, and the local storage needs it.
            request.headers.set('Content-Length', String(init.body.size));
          }
          return answer(request, {});
        },
      }),
    );
  } finally {
    await runtime.db.prepare('DELETE FROM sessions WHERE name = ?').bind('Maintenance tools').run();
  }
}
