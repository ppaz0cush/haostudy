import type { DatabaseSync } from 'node:sqlite';
import { nameOwners } from './owners.ts';
import { readRecords, readWorkspaces } from './records.ts';
import { countRows, quoteName, readTables } from './tables.ts';

/** The free plan of Cloudflare, and what the server refuses (`server/records/write.ts`). */
const LIMITS = {
  database: 500 * 1024 ** 2,
  files: 10 * 1024 ** 3,
  record: 1_900_000,
};

export interface Statistics {
  tables: { table: string; rows: number; bytes: number }[];
  /** The largest records with a text of their own. */
  largest: { table: string; id: string; name: string; bytes: number }[];
  limits: { name: string; used: number; limit: number }[];
  files: { count: number; bytes: number };
}

const LARGEST = 10;
/** Everything else is far away from any limit. */
const LARGE: Readonly<Record<string, string>> = {
  documents: 'length(CAST(blocks AS BLOB)) + length(CAST(plain_text AS BLOB))',
  drawings:
    'length(CAST(content AS BLOB)) + length(CAST(conflicts AS BLOB)) + length(CAST(plain_text AS BLOB))',
};

export function readStatistics(db: DatabaseSync): Statistics {
  const size = readSizes(db);
  const tables = readTables(db).map(({ name }) => ({
    table: name,
    rows: countRows(db, name),
    bytes: size.get(name) ?? 0,
  }));
  const files = db
    .prepare('SELECT count(*) AS count, coalesce(sum(size), 0) AS bytes FROM files')
    .get() as unknown as Statistics['files'];
  const largest = findLargest(db);
  const [{ bytes: pages }] = db
    .prepare('SELECT page_count * page_size AS bytes FROM pragma_page_count, pragma_page_size')
    .all() as [{ bytes: number }];
  return {
    tables,
    largest,
    files: { ...files },
    limits: [
      { name: 'Database', used: pages, limit: LIMITS.database },
      { name: 'Files', used: files.bytes, limit: LIMITS.files },
      { name: 'Largest record', used: largest[0]?.bytes ?? 0, limit: LIMITS.record },
    ],
  };
}

/** What each table needs in the file, together with its indexes. */
const readSizes = (db: DatabaseSync): Map<string, number> =>
  new Map(
    db
      .prepare(
        `SELECT s.tbl_name AS name, sum(d.pgsize) AS bytes
         FROM dbstat d JOIN sqlite_schema s ON s.name = d.name WHERE d.aggregate = TRUE GROUP BY 1`,
      )
      .all()
      .map(({ name, bytes }) => [String(name), Number(bytes)]),
  );

function findLargest(db: DatabaseSync): Statistics['largest'] {
  const rows = Object.entries(LARGE).flatMap(([table, bytes]) =>
    db
      .prepare(
        `SELECT workspace_id AS workspace, id, ${bytes} AS bytes FROM ${quoteName(table)} ORDER BY 3 DESC LIMIT ${LARGEST}`,
      )
      .all()
      .map((row) => ({ table, ...(row as { workspace: string; id: string; bytes: number }) })),
  );
  const owners = new Map(readWorkspaces(db).map(({ id }) => [id, nameOwners(readRecords(db, id))]));
  return rows
    .toSorted((a, b) => b.bytes - a.bytes)
    .slice(0, LARGEST)
    .map(({ workspace, table, id, bytes }) => ({
      table,
      id,
      name: owners.get(workspace)?.get(id) ?? '',
      bytes,
    }));
}
