import { deepStrictEqual } from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

/**
 * Turns an export of the database for SQLite's own program into SQL that Cloudflare can import.
 *
 * Neither of the two formats in which Cloudflare exports is enough for a backup. The usual one silently changes texts that
 * contain line breaks as well as the characters "\n", as notes about programming do
 * (https://github.com/cloudflare/workers-sdk/issues/9042). The other one is exact, but Cloudflare does not import it. It also
 * refuses statements above 100,000 bytes, which one long document exceeds. So long values are written in parts here, and
 * the import puts them together again.
 */
const LONGEST_STATEMENT = 90_000;
/** Shorter values never make a statement too long, because no table has so many columns. */
const SHORT = 2_000;
/** In characters, of which each needs three bytes at most. */
const PART = 20_000;
const PARTS = 'restore_parts';

type Value = null | bigint | number | string | Uint8Array;

export interface ImportableBackup {
  statements: string[];
  /** The original database gives the same answers, unless the export has left something out or changed it. */
  checks: { question: string; answer: Size }[];
}

export interface Size {
  name: string;
  rows: number;
  bytes: number;
}

/** Fails when the result would not lead to exactly the same data as the export. */
export function makeImportable(exported: string): ImportableBackup {
  const original = open(exported);
  const statements = [...writeStatements(original)];
  // All statements of an import belong together, as at Cloudflare.
  const copy = open(`BEGIN;\n${statements.join('\n')}\nCOMMIT;`);
  deepStrictEqual(readSchema(copy).toSorted(byName), readSchema(original).toSorted(byName));
  for (const table of listTables(original)) {
    const copied = readRows(copy, table);
    for (const row of readRows(original, table)) {
      deepStrictEqual(copied.next().value, row, `A row of ${table} is different`);
    }
    if (!copied.next().done) throw new Error(`${table} has too many rows`);
  }
  const checks = [
    COUNT_TABLES,
    ...listTables(original).map((table) => measure(original, table)),
  ].map((question) => ({
    question,
    answer: { ...original.prepare(question).get() } as unknown as Size,
  }));
  original.close();
  copy.close();
  return { statements, checks };
}

/** Cloudflare has tables of its own in every database, which it does not export. */
const COUNT_TABLES =
  "SELECT 'sqlite_schema' AS name, count(*) AS rows, 0 AS bytes FROM sqlite_schema WHERE name NOT LIKE '\\_cf\\_%' ESCAPE '\\'";

function measure(database: DatabaseSync, table: string): string {
  const columns = database.prepare(`SELECT * FROM ${quote(table)}`).columns();
  // How many digits a fraction has depends on the version of SQLite.
  const bytes = columns.map(({ name: column }) => {
    const value = quote(column);
    return `CASE typeof(${value}) WHEN 'null' THEN 0 WHEN 'real' THEN 1 ELSE length(CAST(${value} AS BLOB)) END`;
  });
  return `SELECT ${literal(table)} AS name, count(*) AS rows, coalesce(sum(${bytes.join(' + ')}), 0) AS bytes FROM ${quote(table)}`;
}

function open(sql: string): DatabaseSync {
  // SQLite's own program restores the numbers of `AUTOINCREMENT` in a way that is refused otherwise.
  const database = new DatabaseSync(':memory:', { defensive: false });
  database.exec(sql);
  if (database.isTransaction) throw new Error('The export of the database is not complete');
  return database;
}

function* writeStatements(database: DatabaseSync): Generator<string> {
  yield 'PRAGMA defer_foreign_keys=TRUE;';
  yield `CREATE TABLE ${PARTS} (value INTEGER, part INTEGER, content ANY, PRIMARY KEY (value, part)) STRICT;`;
  const schema = readSchema(database);
  for (const { type, sql } of schema) if (type === 'table') yield `${sql};`;
  let values = 0;
  for (const table of listTables(database)) {
    if (table === 'sqlite_sequence') yield 'DELETE FROM sqlite_sequence;';
    for (const row of readRows(database, table)) {
      const insert = (literals: string[]) =>
        `INSERT INTO ${quote(table)} (${Object.keys(row).map(quote).join(',')}) VALUES (${literals.join(',')});`;
      const literals = Object.values(row).map(literal);
      if (Buffer.byteLength(insert(literals)) <= LONGEST_STATEMENT) {
        yield insert(literals);
        continue;
      }
      for (const [index, value] of Object.values(row).entries()) {
        if (literals[index]!.length <= SHORT) continue;
        values++;
        for (const [part, content] of [...split(value as string | Uint8Array)].entries()) {
          yield `INSERT INTO ${PARTS} VALUES (${values},${part},${literal(content)});`;
        }
        const whole = `(SELECT group_concat(content, '' ORDER BY part) FROM ${PARTS} WHERE value = ${values})`;
        literals[index] = typeof value === 'string' ? whole : `CAST(${whole} AS BLOB)`;
      }
      yield insert(literals);
    }
  }
  for (const { type, sql } of schema) if (type !== 'table') yield `${sql};`;
  yield `DROP TABLE ${PARTS};`;
}

interface SchemaEntry {
  type: string;
  name: string;
  sql: string;
}

/** Without what SQLite creates on its own. */
const readSchema = (database: DatabaseSync) =>
  database
    .prepare(
      "SELECT type, name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY rowid",
    )
    .all() as unknown as SchemaEntry[];

const byName = (a: SchemaEntry, b: SchemaEntry): number => (a.name < b.name ? -1 : 1);

const listTables = (database: DatabaseSync): string[] =>
  database
    .prepare(
      "SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name = 'sqlite_sequence', rowid",
    )
    .all()
    .map((row) => String(row.name));

function readRows(database: DatabaseSync, table: string) {
  const all = database.prepare(`SELECT * FROM ${quote(table)}`);
  // Otherwise 1 and 1.0 could not be told apart.
  all.setReadBigInts(true);
  return all.iterate() as NodeJS.Iterator<Record<string, Value>>;
}

export const quote = (text: string): string => `"${text.replaceAll('"', '""')}"`;

/** Wrangler removes these words, or refuses everything because of them, even when they belong to a note about databases. */
export const forWrangler = (text: string): string =>
  text.replaceAll(/(BEGIN )(TRANSACTION)/gi, "$1'||'$2");

function literal(value: Value): string {
  if (value === null) return 'NULL';
  if (typeof value === 'string') return forWrangler(`'${value.replaceAll("'", "''")}'`);
  if (typeof value === 'bigint') return String(value);
  if (typeof value === 'number') return /[.e]/.test(String(value)) ? String(value) : `${value}.0`;
  return `X'${Buffer.from(value).toString('hex')}'`;
}

function* split(value: string | Uint8Array): Generator<string | Uint8Array> {
  for (let start = 0, end = 0; start < value.length; start = end) {
    end = start + PART;
    // An emoji consists of two characters that cannot be stored one by one.
    if (typeof value === 'string' && /[\uD800-\uDBFF]/.test(value.charAt(end - 1))) end--;
    yield value.slice(start, end);
  }
}
