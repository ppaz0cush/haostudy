import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { REPOSITORY } from '../data/folder.ts';
import { countRows, MIGRATIONS_TABLE, readTables } from './tables.ts';

export interface TableDescription {
  table: string;
  rows: number;
  /** The comment above the table in the migration that creates it. */
  about: string;
  /** Exactly what the database uses, with the comments on its columns. */
  sql: string;
  indexes: string[];
}

const MIGRATIONS = join(REPOSITORY, 'server/migrations');

const readMigrationFiles = (): string[] =>
  readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql'))
    .toSorted()
    .map((name) => readFileSync(join(MIGRATIONS, name), 'utf8'));

export function describeSchema(db: DatabaseSync): TableDescription[] {
  const about = new Map([
    [MIGRATIONS_TABLE, 'Which migrations were applied. Wrangler writes it.'],
    ...readMigrationFiles().flatMap((sql) =>
      Array.from(
        sql.matchAll(/((?:^--.*\n)+)CREATE TABLE (\w+)/gm),
        ([, comment, table]) =>
          [table!, comment!.replaceAll(/^-- ?/gm, '').trim().replaceAll('\n', ' ')] as const,
      ),
    ),
  ]);
  const objects = db
    .prepare('SELECT type, tbl_name AS "table", sql FROM sqlite_schema WHERE sql IS NOT NULL')
    .all() as { type: string; table: string; sql: string }[];
  return readTables(db).map(({ name }) => {
    const own = objects.filter(({ table }) => table === name);
    return {
      table: name,
      rows: countRows(db, name),
      about: about.get(name) ?? '',
      sql: own.find(({ type }) => type === 'table')!.sql,
      indexes: own.filter(({ type }) => type === 'index').map(({ sql }) => sql),
    };
  });
}

/**
 * Tables, indexes and others that differ from what the migrations make: a migration was changed after it had been applied, or
 * somebody has changed the database by hand. Without a table that is `needed`, the requests of this version fail.
 */
export function findSchemaDifferences(db: DatabaseSync): { all: string[]; needed: string[] } {
  const expected = new DatabaseSync(':memory:');
  try {
    for (const sql of readMigrationFiles()) expected.exec(sql);
    const [wanted, present] = [readObjects(expected), readObjects(db)];
    const all = [...new Set([...wanted.keys(), ...present.keys()])].filter(
      (name) => wanted.get(name)?.sql !== present.get(name)?.sql,
    );
    return { all, needed: all.filter((name) => wanted.get(name)?.type === 'table') };
  } finally {
    expected.close();
  }
}

const readObjects = (db: DatabaseSync): Map<string, { type: string; sql: string }> =>
  new Map(
    db
      .prepare(
        String.raw`SELECT name, type, sql FROM sqlite_schema WHERE sql IS NOT NULL AND name <> '${MIGRATIONS_TABLE}'
          AND name NOT LIKE 'sqlite\_%' ESCAPE '\' AND name NOT LIKE '\_cf\_%' ESCAPE '\'`,
      )
      .all()
      .map(({ name, type, sql }) => [String(name), { type: String(type), sql: String(sql) }]),
  );
