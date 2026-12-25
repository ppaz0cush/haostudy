import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { timeStamp } from '../text.ts';
import type { DataFolder } from './folder.ts';

/** Everything at once, so that nothing that the app writes meanwhile makes SQLite begin again. */
const ALL_PAGES = 1_000_000;

/**
 * An exact copy of a database as it is at one moment. SQLite makes it, because the app may be writing: copying the
 * files instead could catch them halfway through a change.
 */
export async function copyDatabase(file: string, target: string): Promise<void> {
  mkdirSync(dirname(target), { recursive: true });
  // Under its final name, there is never half a copy.
  const unfinished = `${target}.part`;
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    await backup(db, unfinished, { rate: ALL_PAGES });
    const copy = new DatabaseSync(unfinished);
    // One file that needs no others next to it, and can be read where nothing can be written.
    copy.exec('PRAGMA journal_mode = DELETE');
    copy.close();
    renameSync(unfinished, target);
  } finally {
    db.close();
    for (const end of ['', '-journal']) rmSync(`${unfinished}${end}`, { force: true });
  }
}

const KEPT_COPIES = 5;

/** Copies the database before something changes it. */
export async function keepCopy(folder: DataFolder, file: string, reason: string): Promise<string> {
  // Left by a process that was stopped halfway.
  removeCopies(folder, (name) => /\.sqlite\.part(-journal)?$/.test(name));
  const target = join(folder.copies, `${timeStamp()}-${reason}.sqlite`);
  await copyDatabase(file, target);
  return target;
}

/**
 * Only after an update has worked. Every attempt makes a copy, and when the update keeps failing, the one from before the
 * first attempt must not make room for them.
 */
export function removeOldCopies(folder: DataFolder): void {
  removeCopies(folder, (name) => /^\d{4}-.*\.sqlite$/.test(name), KEPT_COPIES);
}

function removeCopies({ copies }: DataFolder, matches: (name: string) => boolean, kept = 0): void {
  if (!existsSync(copies)) return;
  const newestFirst = readdirSync(copies).filter(matches).toSorted().toReversed();
  for (const name of newestFirst.slice(kept)) rmSync(join(copies, name));
}
