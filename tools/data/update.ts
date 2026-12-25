import { existsSync } from 'node:fs';
import { plural } from '@/shared/lib/format';
import { tell } from '../command.ts';
import { readDatabase } from './check.ts';
import { keepCopy } from './copies.ts';
import { databaseIn, type DataFolder } from './folder.ts';
import { applyMigrations, readMigrations } from './migrations.ts';

/** Brings the database to the version of the code, after making a copy of it. */
export async function updateDatabase(folder: DataFolder): Promise<void> {
  const file = databaseIn(folder.state);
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
      `The database could not be updated. This brings back the copy from before:\n  npm run tool -- restore ${copy}`,
      { cause: error },
    );
  }
  const left = existsSync(file) ? readDatabase(file, readMigrations).waiting : waiting;
  if (left.length > 0) {
    throw new Error(
      `${plural(left.length, 'migration')} did not reach ${file}: ${left.join(', ')}`,
    );
  }
}
