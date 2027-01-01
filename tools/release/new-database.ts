import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { withDatabase } from './database.ts';
import type { Production } from './production.ts';
import { isDatabaseId, loadSettings, readDatabaseId } from './settings.ts';
import { tell, tellFailure } from './tell.ts';
import { readMigrationFiles, type MigrationFile } from './try-migrations.ts';

/**
 * Prepares a new, empty database for the website: applies the migrations of this folder to it, and takes over the password and the
 * pages of Render from the database that is in use. Nothing else, and it changes nothing in the one in use. It can be
 * stopped and run again at any time, and says again whether both are the same. When to do that: docs/deployment.md, "A new database".
 *
 *   node tools/release/new-database.ts <id of the new database>
 */

/** Files first, because a page needs its HTML. The HTML itself is in the storage for files, which stays the same. */
const TAKEN = [
  { table: 'credentials', what: 'The password' },
  {
    table: 'files',
    what: 'The HTML of the pages of Render',
    condition: 'sha256 IN (SELECT sha256 FROM render_pages)',
  },
  {
    table: 'render_pages',
    what: 'The pages of Render',
    condition: 'sha256 IN (SELECT sha256 FROM files)',
  },
] as const;
/** The server never lets that happen, and nobody could open such a page. */
const WITHOUT_HTML = 'sha256 NOT IN (SELECT sha256 FROM files)';

export interface Preparation {
  /** The database that is in use. It is only read. */
  from: Pick<Production, 'readRows'>;
  to: Pick<
    Production,
    'appliedMigrations' | 'readSchema' | 'applyMigrations' | 'readRows' | 'addRows'
  >;
  migrations: readonly MigrationFile[];
  tell: (text: string) => void;
}

export async function prepareDatabase({ from, to, migrations, tell: say }: Preparation) {
  const applied = await to.appliedMigrations();
  const unknown = applied.filter((name) => !migrations.some((file) => file.name === name));
  if (unknown.length > 0 || (applied.length === 0 && (await to.readSchema()).length > 0)) {
    throw new Error(
      'This database is not new: it has tables that are not from this version. Nothing was changed. Create another one.',
    );
  }
  await to.applyMigrations();
  if (!isDeepStrictEqual(comparable(await to.readSchema()), comparable(schemaAfter(migrations)))) {
    throw new Error(
      'The tables in this database are not those of this version. Probably a migration was changed after it had been applied here. Delete this database, create another one, and begin again.',
    );
  }
  say(`Tables: as ${migrations.map(({ name }) => name).join(', ')} makes them.`);
  for (const one of TAKEN) {
    const { table, what } = one;
    const rows = await from.readRows(table, 'condition' in one ? one.condition : undefined);
    await to.addRows(table, rows);
    if (!isDeepStrictEqual(await to.readRows(table), rows)) {
      throw new Error(
        `The table ${table} is not the same in both databases. Probably something was changed after the first attempt. Delete the new database, create another one, and begin again.`,
      );
    }
    say(`${what}: ${rows.length}, the same in both.`);
  }
  const broken = await from.readRows('render_pages', WITHOUT_HTML);
  if (broken.length > 0) {
    say(
      `NOT taken over, because their HTML is lost: pages of Render with the links ${broken.map(({ link }) => link).join(', ')}.`,
    );
  }
}

type Schema = readonly { name: string; sql: string }[];

function schemaAfter(migrations: readonly MigrationFile[]): Schema {
  const database = new DatabaseSync(':memory:');
  try {
    for (const { sql } of migrations) database.exec(sql);
    return database
      .prepare(
        String.raw`SELECT name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite\_%' ESCAPE '\'`,
      )
      .all() as unknown as Schema;
  } finally {
    database.close();
  }
}

/** Without comments and blanks, which Cloudflare may leave out. */
const comparable = (schema: Schema): Record<string, string> =>
  Object.fromEntries(
    schema
      .map(({ name, sql }) => [name, sql.replaceAll(/--.*$/gm, '').replaceAll(/\s+/g, '')] as const)
      .toSorted(([a], [b]) => (a < b ? -1 : 1)),
  );

if (process.argv[1] === import.meta.filename) {
  try {
    const id = process.argv[2]?.toLowerCase() ?? '';
    loadSettings();
    const inUse = readDatabaseId(process.env);
    if (!isDatabaseId(id)) {
      throw new Error('Name the new database: node tools/release/new-database.ts <its id>');
    }
    if (id === inUse) throw new Error('This is the database that is in use. Create a new one.');
    await withDatabase(inUse, (from) =>
      withDatabase(id, (to) =>
        prepareDatabase({ from, to, migrations: readMigrationFiles(), tell }),
      ),
    );
    tell('The new database is ready. What comes next: docs/deployment.md, "A new database".');
  } catch (error) {
    tellFailure(error);
  }
}
