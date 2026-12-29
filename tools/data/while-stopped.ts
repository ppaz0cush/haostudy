import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { Refusal } from '../command.ts';
import { isDamage } from './damage.ts';
import { databaseIn, type DataFolder } from './folder.ts';
import { userFolder } from './home.ts';
import { isLocked, takeLock } from './lock.ts';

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
    // Whoever tries something out with other data must not be told to stop the app of the user.
    const withoutWindow =
      folder.path === userFolder()
        ? ', or use “fuser -k -TERM 5180/tcp” when it has no window'
        : '';
    throw new Refusal(
      `HaoStudy is running with the data in ${folder.path}. Stop it first: press Ctrl+C where it was started${withoutWindow}.`,
    );
  }
  try {
    return await change();
  } finally {
    release();
  }
}
