import { isDeepStrictEqual } from 'node:util';
import { withDatabase } from './database.ts';
import type { ExactRow, Production } from './production.ts';
import { requireTables } from './same-tables.ts';
import { isDatabaseId, loadSettings, readDatabaseId } from './settings.ts';
import { tell, tellFailure } from './tell.ts';
import { readMigrationFiles, type MigrationFile } from './try-migrations.ts';

/**
 * Prepares a new, empty database for the website: applies the migrations of this folder to it, and takes over the password and the
 * pages of Render from the database that is in use, with which of them are public and what the others remember. Nothing else, and it changes nothing in the one in use. It can be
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
  {
    table: 'render_memory',
    what: 'What he has ticked and written in private pages of Render',
    condition:
      'page_id IN (SELECT id FROM render_pages WHERE sha256 IN (SELECT sha256 FROM files))',
  },
] as const;
/** The server never lets that happen, and nobody could open such a page. */
const WITHOUT_HTML = 'sha256 NOT IN (SELECT sha256 FROM files)';

export interface Preparation {
  /** The database that is in use. It is only read. */
  from: Pick<Production, 'readRows' | 'readSchema'>;
  to: Pick<
    Production,
    'appliedMigrations' | 'readSchema' | 'applyMigrations' | 'readRows' | 'addRows'
  >;
  migrations: readonly MigrationFile[];
  tell: (text: string) => void;
}

const ABOUT_PAGES = "kind = 'render'";

/**
 * What everybody can open stays so, and what is private stays private. Before there was a list of that (`0004_public_links.sql`), every page was public. Concepts that are shared are not in
 * the new database, so they are left out.
 */
async function readPublicPages(from: Preparation['from']): Promise<ExactRow[]> {
  const isThere = 'sha256 IN (SELECT sha256 FROM files)';
  if ((await from.readSchema()).some(({ name }) => name === 'public_links')) {
    return from.readRows(
      'public_links',
      `${ABOUT_PAGES} AND target_id IN (SELECT id FROM render_pages WHERE ${isThere})`,
    );
  }
  const pages = await from.readRows('render_pages', isThere);
  return pages
    .map(({ id, link, created_at: since }) => ({
      link: link!,
      kind: "'render'",
      target_id: id!,
      workspace_id: 'NULL',
      since: since!,
    }))
    .toSorted((a, b) => (a.link < b.link ? -1 : 1));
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
  await requireTables(to, migrations);
  say(`Tables: as ${migrations.map(({ name }) => name).join(', ')} makes them.`);
  const tables = new Set((await from.readSchema()).map(({ name }) => name));
  for (const one of TAKEN) {
    const { table, what } = one;
    // The one in use can be from a time before there was this table.
    const rows = tables.has(table)
      ? await from.readRows(table, 'condition' in one ? one.condition : undefined)
      : [];
    await to.addRows(table, rows);
    const present = await to.readRows(table);
    // Notes that were moved into the new database have files as well.
    const taken =
      table === 'files'
        ? present.filter(({ sha256 }) => rows.some((row) => row.sha256 === sha256))
        : present;
    if (!isDeepStrictEqual(taken, rows)) {
      throw new Error(
        `The table ${table} is not the same in both databases. Probably something was changed after the first attempt. Delete the new database, create another one, and begin again.`,
      );
    }
    say(`${what}: ${rows.length}, the same in both.`);
  }
  const links = await readPublicPages(from);
  await to.addRows('public_links', links);
  if (!isDeepStrictEqual(await to.readRows('public_links', ABOUT_PAGES), links)) {
    throw new Error(
      'Which pages of Render are public is not the same in both databases. Probably something was changed after the first attempt. Delete the new database, create another one, and begin again.',
    );
  }
  say(`Pages of Render that are public: ${links.length}, the same in both.`);
  const broken = await from.readRows('render_pages', WITHOUT_HTML);
  if (broken.length > 0) {
    say(
      `NOT taken over, because their HTML is lost: pages of Render with the links ${broken.map(({ link }) => link).join(', ')}.`,
    );
  }
}

if (process.argv[1] === import.meta.filename) {
  try {
    const id = process.argv[2]?.toLowerCase() ?? '';
    loadSettings();
    const noted = readDatabaseId(process.env);
    if (!isDatabaseId(id)) {
      throw new Error('Name the new database: node tools/release/new-database.ts <its id>');
    }
    // Not the one that is noted here, which may be the new one already.
    const inUse = await withDatabase(noted, async (production) => {
      const version = await production.currentVersion();
      return version && production.databaseOf(version);
    });
    if (!inUse) throw new Error('Cloudflare does not say which database the website uses.');
    if (id === inUse) {
      throw new Error('The website uses this database already. Nothing was changed.');
    }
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
