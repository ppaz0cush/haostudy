import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { plural } from '@/shared/lib/format';
import { sha256Of } from '../checksum.ts';
import { Refusal } from '../command.ts';
import { requireAllData } from '../data/check.ts';
import { copyDatabase } from '../data/copies.ts';
import { isDamage } from '../data/damage.ts';
import { databaseIn, dataFolderAt, type DataFolder } from '../data/folder.ts';
import { hasTable } from '../data/migrations.ts';
import { keyOfFile, openRuntime } from '../data/runtime.ts';
import { compare, type Comparison } from '../stored/compare.ts';
import { openLocal } from '../stored/local.ts';
import type { Source } from '../stored/source.ts';
import { countRows, PRIVATE_TABLES, quoteName, readTables } from '../stored/tables.ts';
import { timeStamp } from '../text.ts';
import { knownFiles } from './files.ts';

/** Builds a complete installation in an empty folder, reads all of it back, and compares it with the source. */
export async function build(
  source: Source,
  folder: DataFolder,
): Promise<{ missingFiles: string[]; comparison: Comparison }> {
  await copyDatabase(source.file, databaseIn(folder.state));
  const missingFiles: string[] = [];
  const runtime = await openRuntime(folder.state);
  try {
    for (const sha256 of knownFiles(source)) {
      const content = await source.readFile(sha256);
      if (content && sha256Of(content) === sha256) {
        await runtime.files.put(keyOfFile(sha256), content, { sha256 });
      } else missingFiles.push(sha256);
    }
    // The start refuses an installation without any file, because a part of its folder is probably missing. Here it is known.
    if (missingFiles.length > 0) await runtime.files.put('missing-files', missingFiles.join('\n'));
  } finally {
    await runtime.close();
  }
  await requireAllData(folder);
  const built = await openLocal(folder);
  try {
    return { missingFiles, comparison: await compare(source, built, 'everything') };
  } finally {
    await built.close();
  }
}

export interface Restored {
  missingFiles: string[];
  comparison: Comparison;
  /** Where the data is that was there before. */
  replaced: string | null;
  /** The password and the keys were in a database that is damaged. */
  hasLostAccess: boolean;
}

/**
 * Puts a source in the place of an installation. Everything is built and checked next to it first, so that a failure
 * changes nothing. What was there before is only moved.
 */
export async function restore(
  source: Source,
  folder: DataFolder,
  acceptsMissingFiles = false,
): Promise<Restored> {
  const next = dataFolderAt(folder.restoring);
  // Left by a process that was stopped halfway.
  rmSync(next.path, { recursive: true, force: true });
  try {
    const { missingFiles, comparison } = await build(source, next);
    if (missingFiles.length > 0 && !acceptsMissingFiles) {
      throw new Refusal(
        `Nothing was restored, because ${plural(missingFiles.length, 'file')} in ${source.description} ${missingFiles.length === 1 ? 'is' : 'are'} missing or damaged. Look for a better backup, or use --despite-damage to restore everything else.`,
      );
    }
    if (!comparison.isSame) {
      throw new Error(
        `Nothing was changed, because what was restored is not the same: ${JSON.stringify(comparison)}`,
      );
    }
    const hasLostAccess = !keepAccess(databaseIn(folder.state), databaseIn(next.state));
    return { missingFiles, comparison, replaced: exchange(folder, next), hasLostAccess };
  } finally {
    rmSync(next.path, { recursive: true, force: true });
  }
}

/**
 * The user knows the password of this installation, not the one of the time when a copy was made. Returns false when
 * it cannot be read any more.
 */
function keepAccess(from: string, to: string): boolean {
  if (!existsSync(from)) return true;
  const db = new DatabaseSync(to);
  try {
    db.prepare('ATTACH ? AS present').run(from);
    const present = new DatabaseSync(from, { readOnly: true });
    const tables = readTables(present).filter(({ name }) => PRIVATE_TABLES.includes(name));
    const isProtected = hasTable(present, 'credentials') && countRows(present, 'credentials') > 0;
    present.close();
    if (!isProtected) return true;
    db.exec('BEGIN');
    for (const { name, columns } of tables) {
      const table = readTables(db).find((it) => it.name === name);
      if (!table) continue;
      const shared = columns.filter((column) => table.columns.includes(column)).map(quoteName);
      db.exec(`DELETE FROM main.${quoteName(name)}`);
      db.exec(
        `INSERT INTO main.${quoteName(name)} (${shared.join(', ')}) SELECT ${shared.join(', ')} FROM present.${quoteName(name)}`,
      );
    }
    db.exec('COMMIT');
    return true;
  } catch (error) {
    // Closing it takes back what was not committed.
    if (isDamage(error)) return false;
    throw error;
  } finally {
    db.close();
  }
}

function exchange(folder: DataFolder, next: DataFolder): string | null {
  if (!existsSync(folder.state)) {
    renameSync(next.state, folder.state);
    return null;
  }
  const replaced = dataFolderAt(join(folder.replaced, timeStamp()));
  mkdirSync(replaced.path, { recursive: true });
  renameSync(folder.state, replaced.state);
  try {
    renameSync(next.state, folder.state);
  } catch (error) {
    renameSync(replaced.state, folder.state);
    throw error;
  }
  return replaced.path;
}
