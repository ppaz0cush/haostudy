import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readD1Migrations } from '@cloudflare/vitest-plugin';
import { createTestHarness } from 'wrangler';
import { loadTypeScript } from '../../tools/typescript.ts';

const path = (relative: string) => fileURLToPath(new URL(`../../${relative}`, import.meta.url));

interface Statement {
  bind: (...values: unknown[]) => Statement;
  run: () => Promise<unknown>;
  all: () => Promise<{ results: Record<string, unknown>[] }>;
}
export interface Database {
  prepare: (sql: string) => Statement;
  batch: (statements: Statement[]) => Promise<unknown>;
}

/** What the cookie of a session is called at an address, see `cookieName` in server/auth/access.ts. */
export const cookieNameAt = (origin: string): string => `haostudy_session_${new URL(origin).port}`;

export interface TestServer {
  url: string;
  db: Database;
  /** Everything as after the first start with the demo content. Returns the cookie of a browser that is signed in. */
  reset: () => Promise<string>;
  /** Removes the password, all sessions and all data. */
  clear: () => Promise<void>;
  /** Changes the password without asking, as the tools of the project can. */
  setPassword: (password: string) => Promise<void>;
  /** Uses the API as a program with a key does. */
  request: <T>(method: string, path: string, body?: object) => Promise<T>;
  /** A key for an AI. */
  createKey: (permission: 'read' | 'write', name?: string) => Promise<string>;
  /** Saves as the app in another browser does. Programs are not allowed to. */
  saveFromBrowser: (path: string, body: object) => Promise<void>;
  stop: () => Promise<void>;
}

/** `stress` is several times the demo content, see `src/mock-data/testing-stress.ts`. */
export type Dataset = 'demo' | 'stress';

const KEPT_TESTS = 10;

/** The finished app on a server of its own, with a database that nobody else uses. `build` is the folder that it is in. */
export async function startTestServer(
  dataset: Dataset,
  build = path('dist-test'),
): Promise<TestServer> {
  const harness = createTestHarness({
    workers: [{ configPath: resolve(build, 'haostudy/wrangler.json') }],
  });
  const { origin } = (await harness.listen()).url;
  const { DB: db } = (await harness.getWorker().getEnv()) as unknown as { DB: Database };
  for (const { queries } of await readD1Migrations(path('server/migrations'))) {
    await db.batch(queries.map((sql) => db.prepare(sql)));
  }
  const { createSession } = await loadTypeScript<{
    createSession: (
      db: Database,
      kind: string,
      name: string,
      permission?: 'read' | 'write',
    ) => Promise<{ token: string }>;
  }>('server/auth/sessions.ts');
  const { createPasswordParameters, deriveProof } = await loadTypeScript<{
    createPasswordParameters: () => { salt: string; iterations: number };
    deriveProof: (password: string, parameters: object) => Promise<string>;
  }>('src/contract/password.ts');
  const { setFirstPassword } = await loadTypeScript<{
    setFirstPassword: (db: Database, password: object) => Promise<void>;
  }>('server/auth/password.ts');
  const { fillServer } = await loadTypeScript<{
    fillServer: (origin: string, cookie: string, dataset: Dataset) => Promise<string>;
  }>('src/data/testing-demo.ts');
  const { token: session } = await createSession(db, 'browser', 'Test');
  const template = await fillServer(origin, `${cookieNameAt(origin)}=${session}`, dataset);
  const { results: tables } = await db
    .prepare(
      `SELECT m.name, (SELECT group_concat(name) FROM pragma_table_info(m.name) WHERE name <> 'workspace_id') AS columns
       FROM sqlite_schema m WHERE m.type = 'table'
       AND EXISTS (SELECT 1 FROM pragma_table_info(m.name) WHERE name = 'workspace_id')`,
    )
    .all();

  /** Nobody sees the data of earlier tests any more. */
  const hideAll = () => [
    db.prepare('DELETE FROM sessions'),
    db.prepare('DELETE FROM ai_tokens'),
    db.prepare('DELETE FROM credentials'),
    db.prepare('DELETE FROM settings'),
    db.prepare("UPDATE workspaces SET status = 'importing', kept_at = NULL"),
  ];
  /** The database would reach the limit of 500 MB after ninety tests. */
  const deleteEarlier = () =>
    db.batch([
      db.prepare('PRAGMA defer_foreign_keys = on'),
      // What refers to others goes first. Otherwise the database looks for it again and again.
      ...tables
        .toReversed()
        .map(({ name }) =>
          db.prepare(`DELETE FROM ${String(name)} WHERE workspace_id <> ?1`).bind(template),
        ),
      db.prepare('DELETE FROM workspaces WHERE id <> ?1').bind(template),
    ]);
  let resets = 0;
  const ask = async (
    method: string,
    resource: string,
    body: object | undefined,
    headers: object,
  ) => {
    const response = await fetch(`${origin}/api/v1${resource}`, {
      method,
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : null,
    });
    if (!response.ok) throw new Error(`${method} ${resource}: ${await response.text()}`);
    return response.json();
  };

  return {
    url: origin,
    db,
    async reset() {
      if (++resets % KEPT_TESTS === 0) await deleteEarlier();
      const id = `wsp_${crypto.randomUUID()}`;
      await db.batch([
        // Copying in the order of the tables is enough then.
        db.prepare('PRAGMA defer_foreign_keys = on'),
        ...hideAll(),
        db
          .prepare(
            `INSERT INTO workspaces (id, status, revision, head, log_revision, log_head, created_at)
             SELECT ?1, 'current', revision, head, log_revision, log_head, created_at FROM workspaces WHERE id = ?2`,
          )
          .bind(id, template),
        ...tables.map(({ name, columns }) =>
          db
            .prepare(
              `INSERT INTO ${String(name)} (workspace_id, ${String(columns)})
               SELECT ?1, ${String(columns)} FROM ${String(name)} WHERE workspace_id = ?2`,
            )
            .bind(id, template),
        ),
      ]);
      return (await createSession(db, 'browser', 'Test')).token;
    },
    async clear() {
      await db.batch(hideAll());
    },
    async setPassword(password) {
      const parameters = createPasswordParameters();
      const proof = await deriveProof(password, parameters);
      await db.prepare('DELETE FROM credentials').run();
      await setFirstPassword(db, { ...parameters, proof });
    },
    async request<T>(method: string, resource: string, body?: object) {
      const { token } = await createSession(db, 'key', 'Another program');
      return (await ask(method, resource, body, { Authorization: `Bearer ${token}` })) as T;
    },
    createKey: async (permission, name = 'AI') =>
      (await createSession(db, 'key', name, permission)).token,
    async saveFromBrowser(resource, body) {
      const { token } = await createSession(db, 'browser', 'Another computer');
      const headers = { Cookie: `${cookieNameAt(origin)}=${token}`, Origin: origin };
      await ask('POST', resource, body, headers);
    },
    stop: () => harness.close(),
  };
}
