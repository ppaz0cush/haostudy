import { API_PATH, type TableName } from '@/contract';
import { generateMockWorkspace } from '@/mock-data/generate';
import { generateStressWorkspace } from '@/mock-data/testing-stress';
import type { StorageChange } from './gateway/types';
import { createConnection } from './server/connection';
import { createServerGateway } from './server/gateway';
import { programActions } from './testing-program';
import { asSent, createServer } from './testing-server';

/**
 * What the requests of the app cost on the server, for `tests/perf/server.spec.ts`. Cloudflare's free plan allows
 * 10 ms of CPU for each request, and 5 million read and 100,000 written rows a day.
 */
export interface Cost {
  /** What the user or the app does. */
  action: string;
  request: string;
  /** Milliseconds that the server itself needs, without the database. Nothing in it waits, so this is CPU time. */
  cpu: number;
  rowsRead: number;
  rowsWritten: number;
  sent: number;
  received: number;
}

interface Statement {
  bind(...values: unknown[]): Statement;
  all(): Promise<Result>;
}
interface Result {
  results: unknown[];
  meta: { rows_read?: number; rows_written?: number };
}
interface Database {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<Result[]>;
}

/** Counts what a database does, and how long. Cloudflare sends everything to it and back as JSON. */
function metered(db: Database) {
  const meter = { time: 0, rowsRead: 0, rowsWritten: 0 };
  const inner = new WeakMap<Statement, Statement>();
  const run = async <T extends Result | Result[]>(
    request: unknown,
    execute: () => Promise<T>,
  ): Promise<T> => {
    JSON.stringify(request);
    const start = performance.now();
    const result = await execute();
    for (const { meta } of [result].flat() as Result[]) {
      meter.rowsRead += meta.rows_read ?? 0;
      meter.rowsWritten += meta.rows_written ?? 0;
    }
    const text = JSON.stringify(result);
    meter.time += performance.now() - start;
    return JSON.parse(text) as T;
  };
  const wrap = (sql: string, statement: Statement, values: unknown[]): Statement => {
    const all = () => run({ sql, values }, () => statement.all());
    const wrapped = {
      bind: (...bound: unknown[]) => wrap(sql, statement.bind(...bound), bound),
      all,
      run: all,
      first: async () => (await all()).results[0] ?? null,
      sql,
      values,
    };
    inner.set(wrapped, statement);
    return wrapped;
  };
  return {
    meter,
    db: {
      prepare: (sql: string) => wrap(sql, db.prepare(sql), []),
      batch: (statements: Statement[]) =>
        run(statements, () => db.batch(statements.map((statement) => inner.get(statement)!))),
    },
  };
}

/**
 * Does what a user does all day, with each action `runs` times, and returns the cost of every single request. Only a
 * D1 database counts rows. Without one, everything happens in this process, which shows how much CPU is needed.
 */
export async function measureCosts(
  dataset: 'demo' | 'stress',
  runs: number,
  d1?: Database,
): Promise<Cost[]> {
  const costs: Cost[] = [];
  const { fetch, env, key } = await createServer(d1 as Parameters<typeof createServer>[0]);
  const { meter, db } = metered(env.DB as unknown as Database);
  let action = '';
  let queue: Promise<unknown> = Promise.resolve();
  const measure = async (url: string, init: RequestInit): Promise<Response> => {
    const request = asSent(url, init);
    Object.assign(meter, { time: 0, rowsRead: 0, rowsWritten: 0 });
    const start = performance.now();
    const response = await fetch(request, { ...env, DB: db });
    const answer = await response.arrayBuffer();
    costs.push({
      action,
      request: `${init.method} ${new URL(url).pathname.replace(/^\/api\/v1/, '').replace(/(wsp|cpt|doc)_[\w-]+/, '{id}')}`,
      cpu: performance.now() - start - meter.time,
      rowsRead: meter.rowsRead,
      rowsWritten: meter.rowsWritten,
      sent: typeof init.body === 'string' ? init.body.length : 0,
      received: answer.byteLength,
    });
    return new Response(answer, response);
  };
  const gateway = createServerGateway(
    createConnection({
      origin: 'http://localhost',
      headers: { Authorization: `Bearer ${key}` },
      // One after the other, because the time of two requests at once cannot be told apart.
      fetch: (url, init) => {
        const response = queue.then(() => measure(url as string, init!));
        queue = response.catch(() => {});
        return response;
      },
    }),
  );

  const snapshot = dataset === 'stress' ? generateStressWorkspace() : generateMockWorkspace();
  action = 'Import';
  await gateway.replaceAll(snapshot);

  let { id: workspaceId, position, collections } = (await gateway.loadWorkspace())!;
  const now = new Date().toISOString();
  const save = async (changes: StorageChange[]) => {
    const batch = `bat_${crypto.randomUUID()}`;
    const result = await gateway.save({
      id: batch,
      workspaceId,
      since: position,
      changes,
      lost: [],
    });
    if (result.type !== 'saved') throw new Error(`${action}: ${JSON.stringify(result)}`);
    ({ position } = result);
  };
  const change = (table: TableName, record: object & { id: string }) =>
    ({ table, id: record.id, value: { ...record, updatedAt: now } }) as unknown as StorageChange;
  const { concepts, questions, boardNodes, relationships } = collections;
  const typical = snapshot.documents.find(({ id }) => id === 'doc_rate-limiting')!;
  const long = snapshot.documents.toSorted((a, b) => b.blocks.length - a.blocks.length)[0]!;
  const nodes = boardNodes.toSorted((a, b) => a.boardId.localeCompare(b.boardId));

  const actions: [string, (run: number) => Promise<unknown>][] = [
    ['Start the app', () => gateway.loadWorkspace()],
    ['Look for news, there are none', () => gateway.fetchChanges(workspaceId, position)],
    ['Open a document', () => gateway.getContent('documents', typical.id)],
    ['Open the longest document', () => gateway.getContent('documents', long.id)],
    ['Edit a document', () => save([change('documents', typical)])],
    ['Edit the longest document', () => save([change('documents', long)])],
    ['Rate a question', (run) => save([change('questions', questions[run]!)])],
    ['Edit a concept', (run) => save([change('concepts', concepts[run]!)])],
    ['Move 50 nodes', () => save(nodes.slice(0, 50).map((node) => change('boardNodes', node)))],
    [
      'Change 400 records, the most at once',
      () => save(relationships.slice(0, 400).map((it) => change('relationships', it))),
    ],
  ];
  for (const [name, act] of actions) {
    action = name;
    for (let run = 0; run < runs; run++) await act(run);
  }
  action = 'Get what another computer has saved';
  const before = position;
  await save([change('concepts', concepts[0]!), change('questions', questions[0]!)]);
  action = 'Get what another computer has saved';
  for (let run = 0; run < runs; run++) await gateway.fetchChanges(workspaceId, before);
  action = 'Backup';
  await gateway.exportAll();

  const program = programActions(async (method, path, content) => {
    const response = await measure(`http://localhost${API_PATH}${path}`, {
      method,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      ...(content && { body: JSON.stringify(content) }),
    });
    if (!response.ok) throw new Error(`${action}: ${await response.text()}`);
    return response.json();
  }, snapshot);
  for (const [name, act] of program) {
    action = name;
    for (let run = 0; run < runs; run++) await act(run);
  }
  return costs;
}
