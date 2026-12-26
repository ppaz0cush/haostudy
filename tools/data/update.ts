import { existsSync } from 'node:fs';
import { plural } from '@/shared/lib/format';
import { Refusal, tell } from '../command.ts';
import { findSchemaDifferences } from '../stored/schema.ts';
import { readDatabase } from './check.ts';
import { keepCopy, removeOldCopies } from './copies.ts';
import { databaseIn, type DataFolder } from './folder.ts';
import { applyMigrations, readMigrations } from './migrations.ts';

/** Brings the database to the version of the code, after making a copy of it. Fails when the code could not work with it. */
export async function updateDatabase(folder: DataFolder): Promise<void> {
  const file = databaseIn(folder.state);
  await applyWaiting(folder, file);
  const { needed } = readDatabase(file, findSchemaDifferences);
  if (needed.length === 0) return;
  throw new Refusal(
    `HaoStudy was not started, because it could not work with the database ${file}. These tables are not as this version needs them: ${needed.join(', ')}. No data was changed. docs/maintenance.md explains what to do, in “It refuses to start”.`,
  );
}

async function applyWaiting(folder: DataFolder, file: string): Promise<void> {
  const { applied, waiting } = existsSync(file)
    ? readDatabase(file, readMigrations)
    : readMigrations(null);
  if (waiting.length === 0) return;
  let copy: string | null = null;
  if (applied.length > 0) {
    copy = await keepCopy(folder, file, `before-${waiting[0]!.replace('.sql', '')}`);
    tell(`Updating the database (${waiting.join(', ')}). A copy of it is in ${copy}`);
  }
  try {
    await applyMigrations(folder.state);
  } catch (error) {
    if (!copy) throw error;
    throw new Error(
      `The database could not be updated. Nothing in it is lost, because each migration is applied completely or not at all, and the next start goes on where this one has stopped. Only the version from before may need its copy again:\n  npm run tool -- restore ${copy}\n\n${(error as Error).message}`,
      { cause: error },
    );
  }
  const left = existsSync(file) ? readDatabase(file, readMigrations).waiting : waiting;
  if (left.length > 0) {
    throw new Error(
      `${plural(left.length, 'migration')} did not reach ${file}: ${left.join(', ')}`,
    );
  }
  removeOldCopies(folder);
}
