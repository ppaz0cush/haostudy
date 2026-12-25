import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Refusal } from '../command.ts';
import { isDamage } from './damage.ts';
import { databaseIn, type DataFolder } from './folder.ts';

const isLocked = (error: unknown): boolean => String(error).includes('database is locked');

/**
 * Taken by whoever runs the app or changes its data. It is a lock of SQLite on a file of its own, because the system
 * takes such a lock back when the process ends, however that happens. Returns null when somebody else has it.
 */
export function takeLock({ path }: DataFolder): (() => void) | null {
  mkdirSync(path, { recursive: true });
  const lock = new DatabaseSync(join(path, 'in-use'));
  try {
    lock.exec('BEGIN EXCLUSIVE');
  } catch (error) {
    lock.close();
    if (isLocked(error)) return null;
    throw error;
  }
  return () => lock.close();
}

/** Whether another program has opened the database, also one that knows nothing about the lock. */
function isOpenElsewhere(file: string): boolean {
  if (!existsSync(file)) return false;
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE; ROLLBACK');
    return false;
  } catch (error) {
    // A damaged one must be replaceable, and nobody can work with it.
    if (isLocked(error) || isDamage(error)) return isLocked(error);
    throw error;
  } finally {
    db.close();
  }
}

/**
 * For commands that change data. The runtime of the app does not wait when somebody else writes, so what the user
 * types at that moment could not be saved. Reading is possible at any time.
 */
export async function whileStopped<T>(folder: DataFolder, change: () => Promise<T>): Promise<T> {
  const release = takeLock(folder);
  if (!release || isOpenElsewhere(databaseIn(folder.state))) {
    release?.();
    throw new Refusal(
      `HaoStudy is running with the data in ${folder.path}. Stop it first: press Ctrl+C where it was started.`,
    );
  }
  try {
    return await change();
  } finally {
    release();
  }
}
