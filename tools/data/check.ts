import { existsSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SPACES } from '@/domain';
import { STATUS_IN } from '../../server/workspaces/workspaces.ts';
import { Refusal } from '../command.ts';
import { DamagedDatabase, findDamageIn } from './damage.ts';
import { databaseIn, type DataFolder } from './folder.ts';
import { countRows } from '../stored/tables.ts';
import { hasTable, readMigrations } from './migrations.ts';
import { openRuntime } from './runtime.ts';

/** Opens a database only for reading. Everything in it is exactly as it is stored. */
export function readDatabase<T>(file: string, read: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return read(db);
  } finally {
    db.close();
  }
}

const countIn = (db: DatabaseSync, table: string): number =>
  hasTable(db, table) ? countRows(db, table) : 0;

/** All but the main one are there from the beginning, so they only count once something was stored in them. */
const THERE_FROM_THE_BEGINNING = SPACES.filter((space) => space !== 'main').map(
  (space) => `'${STATUS_IN[space].replace('$1', 'current')}'`,
);
const hasData = (file: string): boolean =>
  existsSync(file) &&
  readDatabase(
    file,
    (db) =>
      hasTable(db, 'workspaces') &&
      db
        .prepare(
          `SELECT 1 FROM workspaces WHERE status NOT IN (${THERE_FROM_THE_BEGINNING.join(', ')}) OR revision > 1`,
        )
        .get() !== undefined,
  );

/** Every complete database with data in it, wherever it is in the folder. */
const findDatabases = ({ path, app, versions, restoring }: DataFolder): string[] =>
  existsSync(path)
    ? readdirSync(path, { recursive: true, encoding: 'utf8' })
        .map((name) => join(path, name))
        .filter(
          (file) =>
            file.endsWith('.sqlite') &&
            [app, versions, restoring].every((folder) => !isBelow(folder, file)),
        )
        .filter(hasData)
    : [];

const isBelow = (folder: string, file: string): boolean => file.startsWith(folder + sep);

/**
 * Fails when the app would show less than there is. The local runtime finds the data by names that it derives from the
 * configuration. When one of them changes, it creates an empty database without a word, and the user would
 * believe that everything is lost.
 */
export async function requireAllData(folder: DataFolder): Promise<void> {
  const file = databaseIn(folder.state);
  requireIntact(file);
  if (!hasData(file)) {
    const others = findDatabases(folder);
    if (others.length === 0) return;
    throw new Refusal(`HaoStudy was not started, because it would be empty although there is data. Nothing was changed.

It would use:   ${file}
There is data in:
${others.map((other) => `  ${other}`).join('\n')}

docs/maintenance.md explains what to do, in “It refuses to start”.`);
  }
  const { unknown, files } = readDatabase(file, (db) => ({
    unknown: readMigrations(db).unknown,
    files: countIn(db, 'files'),
  }));
  if (unknown.length > 0) {
    throw new Refusal(
      `The data in ${folder.path} was written by a newer version of HaoStudy (${unknown.join(', ')}). Nothing was changed. Use that version again. docs/maintenance.md explains how, and how to take back an update without losing anything.`,
    );
  }
  const runtime = await openRuntime(folder.state);
  try {
    const { results } = await runtime.db.prepare('SELECT id FROM workspaces LIMIT 1').all();
    if (results.length === 0) throw new Refusal(`The runtime does not find the data in ${file}.`);
    if (files > 0 && (await runtime.files.list({ limit: 1 })).objects.length === 0) {
      throw new Refusal(
        `HaoStudy was not started, because none of its ${files} files can be found in ${folder.state}. Nothing was changed. docs/maintenance.md explains what to do, in “It refuses to start”.`,
      );
    }
  } finally {
    await runtime.close();
  }
}

function requireIntact(file: string): void {
  if (!existsSync(file)) return;
  const [damage] = readDatabase(file, (db) => findDamageIn(db, 'quick_check'));
  if (damage) throw new DamagedDatabase(file, damage);
}
