import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { copyDatabase } from '../data/copies.ts';
import { timeStamp } from '../text.ts';
import type { Version } from './store.ts';

/** Every database of a data folder, as a path below that folder. */
const databasesIn = (home: string): string[] =>
  existsSync(join(home, 'state'))
    ? readdirSync(join(home, 'state'), { recursive: true, encoding: 'utf8' })
        .filter((name) => name.endsWith('.sqlite'))
        .map((name) => join('state', name))
    : [];

export async function copyDatabases(home: string, target: string): Promise<void> {
  for (const name of databasesIn(home)) await copyDatabase(join(home, name), join(target, name));
}

/** Before a version opens the data for the first time. */
export async function keepDatabases(home: string, { dataBefore }: Version): Promise<void> {
  // From an attempt that was stopped in the middle, perhaps after its migrations: that is what has to come back.
  if (existsSync(dataBefore)) return;
  const unfinished = `${dataBefore}.part`;
  rmSync(unfinished, { recursive: true, force: true });
  mkdirSync(unfinished, { recursive: true });
  await copyDatabases(home, unfinished);
  renameSync(unfinished, dataBefore);
}

export function forgetDatabases({ dataBefore }: Version): void {
  if (!existsSync(dataBefore)) return;
  // In one step, so that never only some of them are left.
  const unfinished = `${dataBefore}.part`;
  rmSync(unfinished, { recursive: true, force: true });
  renameSync(dataBefore, unfinished);
  rmSync(unfinished, { recursive: true, force: true });
}

/**
 * After a version has failed to come up: brings back each database that it has migrated, because the version from before
 * refuses to open those. Nobody has written into them meanwhile, and what is replaced stays in “replaced” anyway.
 * It can be stopped at any point and done again.
 */
export async function bringBackDatabases(home: string, version: Version): Promise<void> {
  const replaced = join(home, 'replaced', timeStamp());
  for (const name of databasesIn(version.dataBefore)) {
    const [file, before] = [join(home, name), join(version.dataBefore, name)];
    if (migrationsOf(file) === migrationsOf(before)) continue;
    if (existsSync(file)) await copyDatabase(file, join(replaced, name));
    mkdirSync(dirname(file), { recursive: true });
    copyFileSync(before, `${file}.part`);
    // They belong to the file that is replaced.
    for (const end of ['-wal', '-shm']) rmSync(`${file}${end}`, { force: true });
    renameSync(`${file}.part`, file);
  }
  forgetDatabases(version);
}

/** What has changed the structure of a database. The other databases belong to the runtime and have no migrations. */
function migrationsOf(file: string): string {
  if (!existsSync(file)) return 'no database';
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const table = "SELECT 1 FROM sqlite_master WHERE name = 'd1_migrations'";
    if (!db.prepare(table).get()) return '';
    return JSON.stringify(db.prepare('SELECT name FROM d1_migrations ORDER BY name').all());
  } finally {
    db.close();
  }
}
