import { closeSync, openSync, writeSync } from 'node:fs';
import { constants, DatabaseSync, type SQLOutputValue } from 'node:sqlite';
import { hasTable } from '../data/migrations.ts';
import { describeSchema } from '../stored/schema.ts';
import { NOT_COPIED_TABLES, PRIVATE_TABLES, quoteName, readTables } from '../stored/tables.ts';

/**
 * Writes a database as SQL that any SQLite can run, also in ten years and without this app. Tables that say who may use
 * the app, or that it fills by itself, are created, but stay empty.
 */
export function writeDump(db: DatabaseSync, target: string): void {
  // Nobody else on this computer can read it.
  const file = openSync(target, 'w', 0o600);
  try {
    for (const statement of statementsOf(db)) writeSync(file, `${statement}\n`);
  } finally {
    closeSync(file);
  }
}

function* statementsOf(db: DatabaseSync): Generator<string> {
  yield '-- The complete database of HaoStudy. For example: sqlite3 haostudy.sqlite < database.sql';
  yield 'BEGIN TRANSACTION;';
  yield 'PRAGMA defer_foreign_keys = ON;';
  const tables = describeSchema(db);
  for (const { table, about, sql } of tables) {
    yield `\n${about && `-- ${about}\n`}${sql};`;
    if (NOT_COPIED_TABLES.includes(table)) continue;
    yield* rowsOf(db, table);
  }
  yield '';
  for (const { indexes } of tables) yield* indexes.map((sql) => `${sql};`);
  const others = db.prepare("SELECT sql FROM sqlite_schema WHERE type IN ('view', 'trigger')");
  yield* others.all().map(({ sql }) => `${String(sql)};`);
  yield 'COMMIT;';
}

function* rowsOf(db: DatabaseSync, name: string): Generator<string> {
  const { columns, key } = readTables(db).find((table) => table.name === name)!;
  const order = key.length > 0 ? ` ORDER BY ${key.map(quoteName).join(', ')}` : '';
  const rows = db.prepare(`SELECT * FROM ${quoteName(name)}${order}`);
  // Otherwise a whole number and a fraction look the same, and large numbers are refused.
  rows.setReadBigInts(true);
  const start = `INSERT INTO ${quoteName(name)} (${columns.map(quoteName).join(', ')}) VALUES (`;
  for (const row of rows.iterate()) {
    yield `${start}${columns.map((column) => literalOf(row[column]!)).join(', ')});`;
  }
}

/** A value in SQL that becomes exactly the same value again. */
function literalOf(value: SQLOutputValue): string {
  if (value === null) return 'NULL';
  if (typeof value === 'bigint') return String(value);
  if (typeof value === 'number') return literalOfNumber(value);
  if (typeof value !== 'string') return `X'${Buffer.from(value).toString('hex')}'`;
  // SQLite stops reading at this character.
  if (value.includes('\0')) return `CAST(X'${Buffer.from(value).toString('hex')}' AS TEXT)`;
  return `'${value.replaceAll("'", "''")}'`;
}

function literalOfNumber(value: number): string {
  if (!Number.isFinite(value)) return value > 0 ? '9e999' : '-9e999';
  if (Object.is(value, -0)) return '-0.0';
  const text = String(value);
  return /^-?\d+$/.test(text) ? `${text}.0` : text;
}

/** Somebody could have prepared the SQL, and there are other databases on this computer. */
const refuseOtherFiles = (action: number): number =>
  action === constants.SQLITE_ATTACH ? constants.SQLITE_DENY : constants.SQLITE_OK;

/** Makes a database from SQL, also from what other programs for SQLite write. */
export function loadDump(sql: string, target: string): void {
  const db = new DatabaseSync(target);
  try {
    // It is a copy that can be made again, so nothing has to survive a power failure.
    db.exec('PRAGMA foreign_keys = OFF; PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF');
    db.setAuthorizer(refuseOtherFiles);
    db.exec(sql);
    if (db.isTransaction) throw new Error('The end is missing');
    // Otherwise the bytes of deleted rows stay in the file.
    db.exec('PRAGMA secure_delete = ON');
    for (const table of PRIVATE_TABLES) {
      if (hasTable(db, table)) db.exec(`DELETE FROM ${quoteName(table)}`);
    }
  } finally {
    db.close();
  }
}
