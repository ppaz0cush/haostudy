import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { createConnection, RequestError, type Connection } from '@/data/server/connection';
import { OutdatedAppError, ServerFailureError, SignedOutError } from '@/data/gateway/types';
import type { TablePage, Value } from '../../server/maintenance/tables.ts';
import { tellApp } from '../backup/last-backup.ts';
import { Refusal, tell } from '../command.ts';
import { dataFolderAt, userData } from '../data/folder.ts';
import { sourceFrom, temporaryFolder, type Source } from './source.ts';
import { NOT_COPIED_TABLES, quoteName, readTables } from './tables.ts';

/** Small enough for the time that a request has at Cloudflare. A page has at least one row, whatever its size. */
const PAGE_SIZE = 500_000;
const FIRST_LIMIT = 50;
const MAX_LIMIT = 5000;
const ATTEMPTS = 3;

export const isAddress = (place: string): boolean => /^https?:\/\//.test(place);

/** The part of an address that names a server. */
export function serverAt(address: string): string {
  const { origin, protocol, hostname } = new URL(address);
  if (protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(hostname)) {
    throw new Refusal(
      `${origin} is not protected: anybody on the way could read your key. Use https.`,
    );
  }
  return origin;
}

/** Where the tools keep what belongs to a server, next to the data on this computer. */
export const homeOf = (server: string): string =>
  join(userData().path, 'servers', new URL(server).host.replace(':', '-'));

/** Everything that a server has stored, copied into a database of this command. */
export async function openRemote(address: string): Promise<Source> {
  const server = serverAt(address);
  const key = process.env.HAOSTUDY_KEY;
  if (!key) {
    throw new Refusal(
      `A key is needed to read ${server}. Create one there, in Settings, AI access, and put it into HAOSTUDY_KEY.`,
    );
  }
  const connection = createConnection({
    origin: server,
    // Cloudflare refuses some programs that do not say who they are.
    headers: { Authorization: `Bearer ${key}`, 'User-Agent': 'HaoStudy tools' },
  });
  const temporary = temporaryFolder();
  const file = join(temporary.path, 'database.sqlite');
  try {
    await copyFrom(connection, file);
  } catch (error) {
    temporary.remove();
    throw explain(server, error);
  }
  const files = {
    readFile: async (sha256: string) => {
      try {
        const content = await connection.getFile(`/backup/files/${sha256}`);
        return new Uint8Array(await content.arrayBuffer());
      } catch (error) {
        if (error instanceof RequestError && error.code === 'not_found') return null;
        throw explain(server, error);
      }
    },
    listFiles: async () => null,
  };
  const source = sourceFrom(server, file, files, async () => temporary.remove());
  return {
    ...source,
    home: dataFolderAt(homeOf(server)).path,
    tellApp: (at) => tellApp(connection, at),
  };
}

/** The user may be working meanwhile. Everything has to be from one moment, so it begins again then. */
async function copyFrom(connection: Connection, file: string): Promise<void> {
  let state = await readState(connection);
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    rmSync(file, { force: true });
    const db = new DatabaseSync(file, { enableForeignKeyConstraints: false });
    try {
      const isTrigger = (sql: string) => /^CREATE TRIGGER/i.test(sql);
      for (const sql of state.statements) if (!isTrigger(sql)) db.exec(sql);
      for (const { name } of readTables(db)) {
        if (!NOT_COPIED_TABLES.includes(name)) await copyTable(connection, db, name);
      }
      // Not before, because they would count again what was counted when it was stored.
      for (const sql of state.statements) if (isTrigger(sql)) db.exec(sql);
      const present = await readState(connection);
      if (isDeepStrictEqual(present, state)) {
        const [broken] = db.prepare('PRAGMA foreign_key_check').all();
        if (broken) throw new Error(`“${String(broken.table)}” did not arrive completely.`);
        return;
      }
      state = present;
    } finally {
      db.close();
    }
    tell('Something was saved meanwhile. Reading everything again …');
  }
  throw new Refusal(
    'Something was saved again and again while the data was read. Try it when nobody is working with the app.',
  );
}

/** Whatever is saved gives the workspace another head, and an update may change the tables. */
async function readState(connection: Connection) {
  const { statements } = await connection.get<{ statements: string[] }>('/backup/schema');
  const { rows } = await connection.get<TablePage>('/backup/tables/workspaces?limit=5000');
  return { statements, workspaces: rows };
}

async function copyTable(connection: Connection, db: DatabaseSync, table: string): Promise<void> {
  const { columns } = readTables(db).find(({ name }) => name === table)!;
  const insert = db.prepare(
    `INSERT INTO ${quoteName(table)} (${columns.map(quoteName).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
  );
  db.exec('BEGIN');
  for await (const page of readPages(connection, table)) {
    const order = columns.map((column) => page.columns.indexOf(column));
    for (const row of page.rows) insert.run(...order.map((place) => valueOf(row[place]!)));
  }
  db.exec('COMMIT');
}

const valueOf = (value: Value) => (Array.isArray(value) ? Uint8Array.from(value) : value);

/** Rows can be tiny or as large as a book, so every page decides how many the next one has. */
async function* readPages(connection: Connection, table: string): AsyncGenerator<TablePage> {
  let limit = FIRST_LIMIT;
  let after = '';
  for (;;) {
    let page: TablePage;
    try {
      page = await connection.get(
        `/backup/tables/${encodeURIComponent(table)}?limit=${limit}${after}`,
      );
    } catch (error) {
      // The server had no time to finish such a large page.
      if (!(error instanceof ServerFailureError) || limit === 1) throw error;
      limit = Math.ceil(limit / 10);
      continue;
    }
    yield page;
    if (!page.next) return;
    after = `&after=${encodeURIComponent(JSON.stringify(page.next))}`;
    const rowsThatFit = (page.rows.length * PAGE_SIZE) / JSON.stringify(page.rows).length;
    limit = Math.min(MAX_LIMIT, limit * 10, Math.max(1, Math.floor(rowsThatFit)));
  }
}

/** The messages of the connection are for somebody who looks at the app. */
function explain(server: string, error: unknown): unknown {
  if (error instanceof SignedOutError) {
    return new Refusal(`${server} does not accept this key. Was it taken back?`);
  }
  if (error instanceof OutdatedAppError) {
    return new Refusal(
      `${server} has another version than this folder. Bring this folder to the version that is published (git pull).`,
    );
  }
  if (error instanceof RequestError && error.code === 'not_found') {
    return new Refusal(`${server} is no HaoStudy, or its version is too old for this.`);
  }
  return error;
}
