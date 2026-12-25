import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { migrateRecord, type Migration, type TableName } from '@/contract';
import { DEFINITIONS, type RecordDefinition } from '../../server/records/definitions';

const files = readdirSync('server/migrations').toSorted();
const released = files.map((file) => readFileSync(`server/migrations/${file}`, 'utf8'));

/**
 * Every migration with its checksum. A database that has applied one never sees what is changed in it later: the app would
 * start, and every request would fail. So once a file is on `main` or was used with real data, never change it, and write a
 * new one instead. A new one is added here, and as long as only you have used it, you may correct it and its checksum.
 */
const CHECKSUMS = {
  '0001_initial.sql': '2570ba99e3318d74ad03700d4bacf61f1f854a18f6032ae8d1e9dc8f1c09fac9',
  '0002_search_texts.sql': 'a838cd5a8ee309b2c36409f7d25be34022e8bd1771036cd60d005c70f7fa5774',
};
/** The data format that belongs to the first one. */
const VERSION_OF_FIRST = 6;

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

/**
 * A new field gets its value in two places: in the database by a migration here, and in backups and unsaved changes by the one in
 * `src/contract/migrations.ts`. This names the fields for which the two do not agree.
 */
function findDifferentValues(
  migrations: readonly string[],
  definitions: Readonly<Record<string, RecordDefinition>> = DEFINITIONS,
  ofFormat?: readonly Migration[],
): string[] {
  const database = new DatabaseSync(':memory:');
  apply(database, migrations.slice(0, 1));
  database.exec('PRAGMA foreign_keys = OFF');
  fill(database);
  const before = new Set(listColumns(database).map(({ table, name }) => `${table}.${name}`));
  apply(database, migrations.slice(1));
  return Object.entries(definitions).flatMap(([name, { table, fields }]) => {
    const upgraded = migrateRecord(name as TableName, {}, VERSION_OF_FIRST, ofFormat);
    return Object.entries(fields).flatMap(([field, stored]) => {
      if (!('column' in stored) || before.has(`${table}.${stored.column}`)) return [];
      const row = database.prepare(`SELECT "${stored.column}" AS value FROM "${table}"`).get();
      const inDatabase = stored.kind === 'boolean' ? row?.value === 1 : row?.value;
      const inFormat = (upgraded as Record<string, unknown>)[field];
      const text = stored.kind === 'json' ? JSON.stringify(inFormat) : inFormat;
      return inDatabase === text
        ? []
        : [`${name}.${field}: ${JSON.stringify(inDatabase)} and ${JSON.stringify(inFormat)}`];
    });
  });
}

describe('migrations', () => {
  it('are not changed any more once they were applied', () => {
    const present = files.map((file, index) => [
      file,
      createHash('sha256').update(released[index]!).digest('hex'),
    ]);
    expect(Object.fromEntries(present)).toEqual(CHECKSUMS);
  });

  it('give new fields the same value as the data format does', () => {
    expect(findDifferentValues(released)).toEqual([]);

    const { concepts } = DEFINITIONS;
    const source = { kind: 'value', column: 'source' } as const;
    const extended = { concepts: { ...concepts, fields: { ...concepts.fields, source } } };
    const add = (value: string) => [
      ...released,
      `ALTER TABLE concepts ADD COLUMN source TEXT NOT NULL DEFAULT '${value}';`,
    ];
    const ofFormat: Migration[] = [
      {
        version: VERSION_OF_FIRST + 1,
        description: 'Concepts have a source',
        tables: { concepts: (concept: object) => ({ source: '', ...concept }) },
      },
    ];
    expect(findDifferentValues(add(''), extended, ofFormat)).toEqual([]);
    expect(findDifferentValues(add('unknown'), extended, ofFormat)).toEqual([
      'concepts.source: "unknown" and ""',
    ]);
    expect(findDifferentValues(add(''), extended)).toEqual(['concepts.source: "" and undefined']);
  });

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
