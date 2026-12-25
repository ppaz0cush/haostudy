import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const released = readdirSync('server/migrations')
  .toSorted()
  .map((file) => readFileSync(`server/migrations/${file}`, 'utf8'));

interface Column {
  table: string;
  name: string;
  type: string;
  required: number;
  key: number;
}

/** As Cloudflare does: a whole file or nothing, and always with the checks for references. */
function apply(database: DatabaseSync, migrations: string[]): void {
  for (const sql of migrations) database.exec(`BEGIN;\n${sql}\nCOMMIT;`);
}

const listColumns = (database: DatabaseSync): Column[] =>
  database
    .prepare(
      `SELECT tables.name AS "table", columns.name, columns.type, columns."notnull" AS required, columns.pk AS key
       FROM sqlite_schema AS tables, pragma_table_info(tables.name) AS columns
       WHERE tables.type = 'table' ORDER BY tables.rowid, columns.cid`,
    )
    .all() as unknown as Column[];

const byTable = (columns: Column[]) =>
  Object.entries(Object.groupBy(columns, ({ table }) => table));

/** Two rows in each table, with a different value in every column, so that a mix-up is noticed. */
function fill(database: DatabaseSync): void {
  for (const [table, columns] of byTable(listColumns(database))) {
    const references = new Set(
      database
        .prepare('SELECT "from" AS name FROM pragma_foreign_key_list(?)')
        .all(table)
        .map(({ name }) => name),
    );
    for (const row of [1, 2]) {
      const values = columns!.map(({ name, type, required, key }, index): SQLInputValue => {
        const refersToSomething = key > 0 || references.has(name);
        // The second row has only what every row must have.
        if (row === 2 && !required && !key) return null;
        if (type === 'INTEGER') return key ? row : row * 100 + index;
        if (type === 'REAL') return row * 100 + index + 0.5;
        // In quotes, because some columns only accept JSON.
        return JSON.stringify(refersToSomething ? `row ${row}` : `${table}.${name} ${row}`);
      });
      // Some tables can only have one row.
      database
        .prepare(`INSERT OR IGNORE INTO "${table}" VALUES (${values.map(() => '?').join(', ')})`)
        .run(...values);
    }
  }
}

const readAll = (database: DatabaseSync, columns: Column[]) =>
  Object.fromEntries(
    byTable(columns).map(([table, own]) => {
      const names = own!.map(({ name }) => `"${name}"`).join(', ');
      return [table, database.prepare(`SELECT ${names} FROM "${table}" ORDER BY ${names}`).all()];
    }),
  );

/** Every database that is in use somewhere has seen the first few migrations, and gets all others later. */
function tryWithData(migrations: string[]): void {
  for (let seen = 1; seen < migrations.length; seen++) {
    const database = new DatabaseSync(':memory:');
    apply(database, migrations.slice(0, seen));
    database.exec('PRAGMA foreign_keys = OFF');
    fill(database);
    database.exec('PRAGMA foreign_keys = ON');
    expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    const columns = listColumns(database);
    const before = readAll(database, columns);
    for (const [table, rows] of Object.entries(before)) expect(rows, table).not.toEqual([]);

    apply(database, migrations.slice(seen));
    expect(readAll(database, columns)).toEqual(before);
    expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  }
}

/**
 * Cloudflare looks for the exact word to find the end of a trigger, and does not find it after a line that ends as in
 * Windows. SQLite does not care, so it would only fail in production (cloudflare/workers-sdk#15314).
 */
const hasTriggersForCloudflare = (sql: string) =>
  !sql.includes('\r') &&
  sql
    .split(/\bCREATE\s+TRIGGER\b/i)
    .slice(1)
    .every((trigger) => /\bBEGIN\b/i.exec(trigger)?.[0] === 'BEGIN');

describe('migrations', () => {
  it('have triggers that Cloudflare understands', () => {
    expect(released.join('\n')).toMatch(/CREATE TRIGGER/);
    expect(released.every(hasTriggersForCloudflare)).toBe(true);
    const trigger = 'CREATE TRIGGER t AFTER DELETE ON files BEGIN SELECT 1; END;';
    expect(hasTriggersForCloudflare(trigger)).toBe(true);
    expect(hasTriggersForCloudflare(trigger.toLowerCase())).toBe(false);
    expect(hasTriggersForCloudflare(trigger.replace('BEGIN ', 'BEGIN\r\n'))).toBe(false);
  });

  it('keep everything that was in the database before', () => {
    tryWithData(released);
  });

  const add = 'ALTER TABLE topics ADD COLUMN icon TEXT;';
  const rebuild = (select: string) => `
    CREATE TABLE new_settings (name TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT;
    INSERT INTO new_settings SELECT ${select} FROM settings;
    DROP TABLE settings;
    ALTER TABLE new_settings RENAME TO settings;`;

  it('may add something', () => {
    expect(() => tryWithData([...released, add, rebuild('name, value, updated_at')])).not.toThrow();
  });

  it.each([
    ['removes rows', 'DELETE FROM question_reviews WHERE previous_confidence IS NULL;'],
    ['mixes up columns', rebuild('name, updated_at, value')],
    ['removes a column', 'ALTER TABLE questions DROP COLUMN note;'],
    ['leaves references to nothing', 'PRAGMA defer_foreign_keys = ON; DELETE FROM topics;'],
  ])('are refused when one %s', (_, sql) => {
    expect(() => tryWithData([...released, add, sql])).toThrow();
  });
});
