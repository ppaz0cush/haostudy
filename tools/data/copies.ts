import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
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
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    // Under its final name, there is never half a copy.
    await backup(db, `${target}.part`, { rate: ALL_PAGES });
    const copy = new DatabaseSync(`${target}.part`);
    // One file that needs no others next to it, and can be read where nothing can be written.
    copy.exec('PRAGMA journal_mode = DELETE');
    copy.close();
    renameSync(`${target}.part`, target);
  } finally {
    db.close();
  }
}

const KEPT_COPIES = 5;

/** Copies the database before something changes it, and removes the oldest copies. */
export async function keepCopy(folder: DataFolder, file: string, reason: string): Promise<string> {
  const target = join(folder.copies, `${timeStamp()}-${reason}.sqlite`);
  await copyDatabase(file, target);
  const copies = readdirSync(folder.copies).filter((name) => /^\d{4}-.*\.sqlite$/.test(name));
  for (const name of copies.toSorted().slice(0, -KEPT_COPIES)) rmSync(join(folder.copies, name));
  return target;
}
