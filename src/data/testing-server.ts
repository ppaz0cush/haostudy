import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readD1Migrations } from '@cloudflare/vitest-plugin';
import { BASES, spaceAt } from '@/domain';
import type { Connection } from './server/connection';
import { outsideOfTime } from './testing-clock';
import { onNoComputer } from './testing-computer';

/**
 * The real server within the process of a test, so that everything a test does goes through the same requests as
 * in a browser. Its database is the SQLite of Node, which is much faster than starting Cloudflare's runtime. How the
 * server behaves there is what its own tests are about.
 */
class Statement {
  readonly #db: DatabaseSync;
  readonly #sql: string;
  readonly #values: readonly SQLInputValue[];
  constructor(db: DatabaseSync, sql: string, values: readonly SQLInputValue[] = []) {
    this.#db = db;
    this.#sql = sql;
    this.#values = values;
  }
  bind(...values: (SQLInputValue | ArrayBuffer)[]): Statement {
    const accepted = values.map((value) =>
      value instanceof ArrayBuffer ? new Uint8Array(value) : value,
    );
    return new Statement(this.#db, this.#sql, accepted);
  }
  runNow() {
    const rows = this.#db.prepare(this.#sql).all(...this.#values);
    // D1 returns binary data as a list of numbers.
    const results = rows.map((row) =>
      Object.fromEntries(
        Object.entries(row).map(([name, value]) => [
          name,
          value instanceof Uint8Array ? [...value] : value,
        ]),
      ),
    );
    const { changes } = this.#db.prepare('SELECT changes() AS changes').get()!;
    return { success: true, results, meta: { changes: Number(changes) } };
  }
  async all() {
    return this.runNow();
  }
  async run() {
    return this.runNow();
  }
  async first() {
    return this.runNow().results[0] ?? null;
  }
}

class Database {
  readonly #db = new DatabaseSync(':memory:');
  prepare(sql: string): Statement {
    return new Statement(this.#db, sql);
  }
  /** All statements or none of them, as in D1. A test can have begun a transaction around it. */
  async batch(statements: readonly Statement[]) {
    this.#db.exec('SAVEPOINT batch');
    try {
      const results = statements.map((statement) => statement.runNow());
      this.#db.exec('RELEASE batch');
      return results;
    } catch (error) {
      if (this.#db.isTransaction) this.#db.exec('ROLLBACK TO batch; RELEASE batch');
      throw error;
    }
  }
}

class Files {
  readonly #files = new Map<string, ArrayBuffer>();
  async put(key: string, body: BodyInit): Promise<void> {
    this.#files.set(key, await new Response(body).arrayBuffer());
  }
  async get(key: string) {
    const content = this.#files.get(key);
    if (!content) return null;
    const response = new Response(content);
    return {
      body: response.body,
      size: content.byteLength,
      text: () => response.text(),
      arrayBuffer: () => response.arrayBuffer(),
    };
  }
}

/** The types of the server only exist in its own project, so it is loaded without them. */
const load = <T>(path: string): Promise<T> =>
  import(/* @vite-ignore */ join(import.meta.dirname, '../../server', path));

const folder = join(import.meta.dirname, '../../server/migrations');
const [migrations, { createApp }, { createSession }] = await Promise.all([
  readD1Migrations(folder),
  load<{
    createApp: () => { fetch: (request: Request, env: object) => Promise<Response> };
  }>('app.ts'),
  load<{
    createSession: (db: object, kind: string, name: string) => Promise<{ token: string }>;
  }>('auth/sessions.ts'),
]);
const app = createApp();

/** A server of its own, with a browser that is signed in and a key for a program. Its database is new, unless one is ready. */
export async function createServer(ready?: Pick<Database, 'prepare' | 'batch'>) {
  const env = { DB: ready ?? new Database(), FILES: new Files(), ENVIRONMENT: 'local' };
  if (!ready) {
    for (const { queries } of migrations) {
      await env.DB.batch(queries.map((sql) => env.DB.prepare(sql)));
    }
  }
  const { token: session } = await createSession(env.DB, 'browser', 'Test');
  const { token: key } = await createSession(env.DB, 'key', 'Test');
  return { fetch: app.fetch, env, session, key };
}

let server = await createServer();

/** A new server without any data for the next test. */
export async function resetServer(): Promise<void> {
  server = await createServer();
}

/** Looks into the database, or changes it in a way that the server never would. */
export const runSql = async (sql: string, ...values: SQLInputValue[]) =>
  (
    await server.env.DB.prepare(sql)
      .bind(...values)
      .all()
  ).results;

/** A request as it arrives at a server. Browsers add all of this on their own. */
export function asSent(url: string, init: RequestInit, session: string): Request {
  const headers = new Headers(init.headers);
  headers.set('Cookie', `haostudy_session=${session}`);
  headers.set('Origin', new URL(url).origin);
  // Text travels as bytes. Turning it into them is no work of the server, whose time is measured (testing-costs.ts).
  const body = typeof init.body === 'string' ? new TextEncoder().encode(init.body) : init.body;
  if (body) headers.set('Content-Length', String(new Blob([body as Blob]).size));
  return new Request(url, { ...init, body: body ?? null, headers });
}

const ask = (request: Request): Promise<Response> =>
  outsideOfTime(() => onNoComputer(() => server.fetch(request, server.env)));

/** What a test does to the way between a tab and the server. */
export interface Network {
  /** Requests never arrive. */
  isOffline: boolean;
  /** Saves arrive, but their answers do not. */
  losesAnswers: boolean;
  /** The server refuses to save, as with a full database. */
  fail: boolean;
  /** Saves wait for this before they are sent. */
  gate: Promise<void> | null;
  /** The way to the server and back, each, in milliseconds. */
  latency: number;
  /** Decides about each request on its own instead, reading included. `arrive` lets the server answer it. */
  travel?: (arrive: () => Promise<Response>, isReading: boolean) => Promise<Response>;
}

export function connect(
  createConnection: (options: object) => Connection,
  network?: Network,
): Connection {
  const send = (url: string, init: RequestInit) => ask(asSent(url, init, server.session));
  const travel = () => new Promise((resolve) => setTimeout(resolve, network?.latency));
  const sendDisturbed = async (url: string, init: RequestInit) => {
    if (network?.isOffline) throw new TypeError('Failed to fetch');
    if (network?.travel) return network.travel(() => send(url, init), init.method === 'GET');
    const isSave = init.method === 'POST' && url.endsWith('/changes');
    if (!network || !isSave) return send(url, init);
    await network.gate;
    if (network.latency > 0) await travel();
    if (network.isOffline) throw new TypeError('Failed to fetch');
    if (network.fail) {
      const error = { code: 'storage_full', message: 'The database is full' };
      return Response.json({ error }, { status: 507 });
    }
    const answer = await send(url, init);
    if (network.latency > 0) await travel();
    if (network.losesAnswers) throw new TypeError('Failed to fetch');
    return answer;
  };
  // As the app does: a tab asks for the workspace that its address names.
  const { api } = BASES[spaceAt(globalThis.location?.pathname ?? '/')];
  return createConnection({ origin: `http://localhost${api}`, fetch: sendDisturbed });
}

/** Asks like a program with a key. */
export async function askAsProgram(
  method: string,
  path: string,
  content?: object,
): Promise<{ status: number; answer: unknown }> {
  const body = content && new TextEncoder().encode(JSON.stringify(content));
  const headers = new Headers({ Authorization: `Bearer ${server.key}` });
  if (body) {
    headers.set('Content-Type', 'application/json');
    headers.set('Content-Length', String(body.length));
  }
  const request = new Request(`http://localhost/api/v1${path}`, {
    method,
    headers,
    body: body ?? null,
  });
  const response = await ask(request);
  return { status: response.status, answer: await response.json() };
}
