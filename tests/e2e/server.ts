import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readD1Migrations } from '@cloudflare/vitest-plugin';
import { createTestHarness, unstable_readConfig } from 'wrangler';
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

/** The Worker at which strangers open the pages of Render. Here it has a name that every browser finds on this computer. */
function publicDoor() {
  const configPath = path('server/render/door/wrangler.jsonc');
  const { name, main, services, compatibility_date } = unstable_readConfig({ config: configPath });
  const directory = resolve(configPath, '../public');
  const routes = ['render.localhost/*'];
  return { name, main, services, compatibility_date, assets: { directory }, routes };
}

/** What the cookie of a session is called at an address, see `cookieName` in server/auth/access.ts. */
export const cookieNameAt = (origin: string): string => `haostudy_session_${new URL(origin).port}`;

/** What other programs and computers do, in one of the workspaces. */
export interface Elsewhere {
  /** Uses the API as a program with a key does. */
  request: <T>(method: string, path: string, body?: object) => Promise<T>;
  /** Saves as the app in another browser does. Programs are not allowed to. */
  saveFromBrowser: (path: string, body: object) => Promise<void>;
}

export interface TestServer extends Elsewhere {
  url: string;
  db: Database;
  inDraft: Elsewhere;
  inWiki: Elsewhere;
  inTech: Elsewhere;
  inLife: Elsewhere;
  /** Everything as after the first start with the demo content. Returns the cookie of a browser that is signed in. */
  reset: () => Promise<string>;
  /** Removes the password, all sessions and all data. */
  clear: () => Promise<void>;
  /** Changes the password without asking, as the tools of the project can. */
  setPassword: (password: string) => Promise<void>;
  /** A key for an AI. */
  createKey: (permission: 'read' | 'write', name?: string) => Promise<string>;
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
    workers: [{ configPath: resolve(build, 'haostudy/wrangler.json') }, { config: publicDoor() }],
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
  /** They are there from the beginning, and empty. */
  const others = (
    await db
      .prepare(
        "SELECT id, status FROM workspaces WHERE status IN ('draft-current', 'current-wiki', 'current-tech', 'current-life')",
      )
      .all()
  ).results.map(({ id, status }) => ({ id: String(id), status: String(status) }));
  const originals = JSON.stringify([template, ...others.map(({ id }) => id)]);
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
    db.prepare('DELETE FROM render_pages'),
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
          db
            .prepare(
              `DELETE FROM ${String(name)} WHERE workspace_id NOT IN (SELECT value FROM json_each(?1))`,
            )
            .bind(originals),
        ),
      db
        .prepare('DELETE FROM workspaces WHERE id NOT IN (SELECT value FROM json_each(?1))')
        .bind(originals),
    ]);
  /** Something for one test, which it may change. */
  const copyOf = (original: string, status: string) => {
    const id = `wsp_${crypto.randomUUID()}`;
    return [
      db
        .prepare(
          `INSERT INTO workspaces (id, status, revision, head, log_revision, log_head, created_at)
           SELECT ?1, ?3, revision, head, log_revision, log_head, created_at FROM workspaces WHERE id = ?2`,
        )
        .bind(id, original, status),
      ...tables.map(({ name, columns }) =>
        db
          .prepare(
            `INSERT INTO ${String(name)} (workspace_id, ${String(columns)})
             SELECT ?1, ${String(columns)} FROM ${String(name)} WHERE workspace_id = ?2`,
          )
          .bind(id, original),
      ),
    ];
  };
  let resets = 0;
  const at = (base: string): Elsewhere => {
    const ask = async (
      method: string,
      resource: string,
      body: object | undefined,
      headers: object,
    ) => {
      const response = await fetch(`${origin}${base}/api/v1${resource}`, {
        method,
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : null,
      });
      if (!response.ok) throw new Error(`${method} ${resource}: ${await response.text()}`);
      return response.json();
    };
    return {
      async request<T>(method: string, resource: string, body?: object) {
        const { token } = await createSession(db, 'key', 'Another program');
        return (await ask(method, resource, body, { Authorization: `Bearer ${token}` })) as T;
      },
      async saveFromBrowser(resource, body) {
        const { token } = await createSession(db, 'browser', 'Another computer');
        const headers = { Cookie: `${cookieNameAt(origin)}=${token}`, Origin: origin };
        await ask('POST', resource, body, headers);
      },
    };
  };

  return {
    ...at(''),
    inDraft: at('/draft'),
    inWiki: at('/wiki'),
    inTech: at('/tech'),
    inLife: at('/life'),
    url: origin,
    db,
    async reset() {
      if (++resets % KEPT_TESTS === 0) await deleteEarlier();
      await db.batch([
        // Copying in the order of the tables is enough then.
        db.prepare('PRAGMA defer_foreign_keys = on'),
        ...hideAll(),
        ...copyOf(template, 'current'),
        ...others.flatMap(({ id, status }) => copyOf(id, status)),
      ]);
      return (await createSession(db, 'browser', 'Test')).token;
    },
    async clear() {
      await db.batch([
        db.prepare('PRAGMA defer_foreign_keys = on'),
        ...hideAll(),
        ...others.flatMap(({ id, status }) => copyOf(id, status)),
      ]);
    },
    async setPassword(password) {
      const parameters = createPasswordParameters();
      const proof = await deriveProof(password, parameters);
      await db.prepare('DELETE FROM credentials').run();
      await setFirstPassword(db, { ...parameters, proof });
    },
    createKey: async (permission, name = 'AI') =>
      (await createSession(db, 'key', name, permission)).token,
    stop: () => harness.close(),
  };
}
