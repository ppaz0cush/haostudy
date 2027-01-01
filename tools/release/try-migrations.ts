import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { quote } from './importable.ts';

export interface MigrationFile {
  name: string;
  sql: string;
}

/** Those of this folder, in order. */
export const readMigrationFiles = (): MigrationFile[] =>
  readdirSync('server/migrations')
    .filter((name) => name.endsWith('.sql'))
    .toSorted()
    .map((name) => ({ name, sql: readFileSync(`server/migrations/${name}`, 'utf8') }));

/**
 * What is stored only grows (docs/database.md), so that nothing is lost, and the version before still understands it. The tests look at that with invented data. Only
 * the data of the user can contain what nobody has thought of, so a release tries everything new with a copy of them first.
 */
export function tryMigrations(copy: readonly string[], waiting: readonly MigrationFile[]): void {
  const database = new DatabaseSync(':memory:', { defensive: false });
  try {
    database.exec(`BEGIN;\n${copy.join('\n')}\nCOMMIT;`);
    for (const migration of waiting) applyWithoutLoss(database, migration);
  } finally {
    database.close();
  }
}

/** A comment in the file says what goes on purpose, a table or a column: "-- loses: concept_references, questions.difficulty". */
const LOSES = /^-- loses: (.+)$/gm;
/** With another value there, every browser loads everything again (`LOAD_AGAIN` in server/workspaces/delta.ts). */
const NOTICES = ['workspaces.head', 'workspaces.log_head', 'workspaces.log_revision'];

/** Applies a file as Cloudflare does, all of it or nothing, and fails when a value from before is not there any more. */
export function applyWithoutLoss(database: DatabaseSync, { name: file, sql }: MigrationFile): void {
  const tables = listTables(database).map((table) => ({ table, ...columnsOf(database, table) }));
  database.exec("ATTACH ':memory:' AS earlier");
  try {
    for (const { table } of tables) {
      database.exec(`CREATE TABLE earlier.${quote(table)} AS SELECT * FROM main.${quote(table)}`);
    }
    try {
      database.exec(`BEGIN;\n${sql}\nCOMMIT;`);
    } catch (error) {
      if (database.isTransaction) database.exec('ROLLBACK');
      throw new Error(`${file} cannot be applied: ${(error as Error).message}`, { cause: error });
    }
    const intended = [...sql.matchAll(LOSES)].flatMap(([, names]) => names!.split(/,\s*/));
    const given = new Set([...NOTICES, ...intended]);
    const lost = tables
      .filter(({ table }) => !given.has(table))
      .flatMap((one) => findLosses(database, one, given));
    const loose = database.prepare('PRAGMA main.foreign_key_check').all();
    if (loose.length > 0) lost.push(`what ${loose.length} rows refer to`);
    if (lost.length > 0) {
      throw new Error(
        `${file} loses or changes ${lost.join(', ')}. What is stored only grows, see docs/database.md`,
      );
    }
  } finally {
    database.exec('DETACH earlier');
  }
}

interface Table {
  table: string;
  columns: string[];
  /** What tells its rows apart. */
  keys: string[];
}

function findLosses(
  database: DatabaseSync,
  { table, columns, keys }: Table,
  given: ReadonlySet<string>,
): string[] {
  const now = new Set(columnsOf(database, table).columns);
  if (now.size === 0) return [`the table ${table}`];
  if (!keys.every((key) => now.has(key))) return [`the key of ${table}`];
  const watched = columns.filter((column) => !given.has(`${table}.${column}`));
  const gone = watched.filter((column) => !now.has(column));
  const kept = watched.filter((column) => now.has(column)).map(quote);
  const [before, after] = [`earlier.${quote(table)} b`, `main.${quote(table)} a`];
  const isSame = keys.map((key) => `a.${quote(key)} IS b.${quote(key)}`).join(' AND ');
  const { rows } = database
    .prepare(
      `SELECT count(*) AS rows FROM ${before} WHERE NOT EXISTS (SELECT 1 FROM ${after} WHERE ${isSame})`,
    )
    .get() as { rows: number };

  const changed = new Map<string, number>();
  const pairs = kept.map((column, index) => `b.${column} AS b${index}, a.${column} AS a${index}`);
  const isDifferent = kept.map((column) => `a.${column} IS NOT b.${column}`).join(' OR ');
  const different = database.prepare(
    `SELECT ${pairs.join(', ')} FROM ${before} JOIN ${after} ON ${isSame} WHERE ${isDifferent}`,
  );
  for (const row of different.iterate()) {
    for (const [index, column] of kept.entries()) {
      if (isMore(row[`b${index}`], row[`a${index}`])) continue;
      changed.set(column, (changed.get(column) ?? 0) + 1);
    }
  }
  return [
    ...(rows > 0 ? [`${rows} rows of ${table}`] : []),
    ...gone.map((column) => `${table}.${column}`),
    ...[...changed].map(([column, count]) => `${table}.${JSON.parse(column)} in ${count} rows`),
  ];
}

/** Whether everything from before is still in it. A filter as JSON may have got another field. */
function isMore(before: unknown, after: unknown): boolean {
  if (isDeepStrictEqual(before, after)) return true;
  const [earlier, later] = [parse(before), parse(after)];
  return earlier !== undefined && later !== undefined && contains(later, earlier);
}

function parse(value: unknown): unknown {
  try {
    return typeof value === 'string' ? (JSON.parse(value) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

function contains(all: unknown, part: unknown): boolean {
  if (Array.isArray(all) && Array.isArray(part)) {
    return part.every((item) => all.some((other) => contains(other, item)));
  }
  if (isRecord(all) && isRecord(part)) {
    return Object.entries(part).every(([name, value]) => name in all && contains(all[name], value));
  }
  return isDeepStrictEqual(all, part);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const listTables = (database: DatabaseSync): string[] =>
  database
    .prepare(
      "SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'",
    )
    .all()
    .map((row) => String(row.name));

function columnsOf(database: DatabaseSync, table: string): Omit<Table, 'table'> {
  const all = database
    .prepare("SELECT name, pk FROM pragma_table_info(?, 'main') ORDER BY cid")
    .all(table) as unknown as { name: string; pk: number }[];
  const columns = all.map(({ name }) => name);
  const keys = all.filter(({ pk }) => pk > 0).map(({ name }) => name);
  return { columns, keys: keys.length > 0 ? keys : columns };
}
