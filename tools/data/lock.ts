import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Refusal } from '../command.ts';
import type { DataFolder } from './folder.ts';

/**
 * Taken by whoever runs the app with a folder or changes its data. It is a lock of SQLite on a file of its own, because the
 * system takes such a lock back when the process ends, however that happens. Returns null when somebody else has it.
 */
export function takeLock({ path }: DataFolder): (() => void) | null {
  // Other accounts on this computer cannot read what is in it.
  mkdirSync(path, { recursive: true, mode: 0o700 });
  const lock = new DatabaseSync(join(path, 'in-use'));
  try {
    lock.exec('BEGIN EXCLUSIVE');
  } catch (error) {
    lock.close();
    if (String(error).includes('database is locked')) return null;
    throw error;
  }
  return () => lock.close();
}

/** For commands that change data. The runtime of the app does not wait when somebody else writes, so that it could not save then. */
export async function whileStopped<T>(folder: DataFolder, change: () => Promise<T>): Promise<T> {
  const release = takeLock(folder);
  if (!release) {
    throw new Refusal(
      `HaoStudy is running with the data in ${folder.path}. Stop it first, with Ctrl+C where it was started.`,
    );
  }
  try {
    return await change();
  } finally {
    release();
  }
}
