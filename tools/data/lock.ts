import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const isLocked = (error: unknown): boolean => String(error).includes('database is locked');

/**
 * Taken by whoever runs the app or changes its data. It is a lock of SQLite on a file of its own, because the system
 * takes such a lock back when the process ends, however that happens. Returns null when somebody else has it.
 */
export function takeLock({ path }: { path: string }): (() => void) | null {
  // Other accounts on this computer cannot read what is in it.
  mkdirSync(path, { recursive: true, mode: 0o700 });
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
