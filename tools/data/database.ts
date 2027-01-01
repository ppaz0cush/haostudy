import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';

/** Opens a database only for reading. Everything in it is exactly as it is stored. */
export function readDatabase<T>(file: string, read: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return read(db);
  } finally {
    db.close();
  }
}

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
