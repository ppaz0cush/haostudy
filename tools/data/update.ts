import { existsSync } from 'node:fs';
import { Refusal } from '../command.ts';
import { findSchemaDifferences } from '../stored/schema.ts';
import { DamagedDatabase, findDamageIn } from './damage.ts';
import { readDatabase } from './database.ts';
import { databaseIn, type DataFolder } from './folder.ts';
import { applyMigrations, readMigrations } from './migrations.ts';

/** Brings the database in a folder to the version of the code, or makes one. */
export async function updateDatabase(folder: DataFolder): Promise<void> {
  const file = databaseIn(folder.state);
  const [damage] = existsSync(file)
    ? readDatabase(file, (db) => findDamageIn(db, 'quick_check'))
    : [];
  if (damage) throw new DamagedDatabase(file, damage);
  const { waiting, unknown } = existsSync(file)
    ? readDatabase(file, readMigrations)
    : readMigrations(null);
  if (unknown.length > 0) {
    throw new Refusal(
      `The data in ${folder.path} was written by another version of HaoStudy (${unknown.join(', ')}). Nothing was changed. Use that version, or another folder.`,
    );
  }
  if (waiting.length > 0) await applyMigrations(folder.state);
}

/** Fails when the code could not work with the database, although it has seen the same migrations. */
export function requireTables(folder: DataFolder): void {
  const file = databaseIn(folder.state);
  const { needed } = readDatabase(file, findSchemaDifferences);
  if (needed.length === 0) return;
  throw new Refusal(
    `This version cannot work with the database in ${folder.path}, because these tables are not as it needs them: ${needed.join(', ')}. No data was changed. Usually a migration was changed after it had been applied here. When nothing in this folder is needed any more, delete ${folder.state}, and it begins again.`,
  );
}
