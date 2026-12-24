import type { StorageChange } from '../gateway/types';
import { currentSchemaVersion, migrateRecord } from '../migrations';

/** A change that is not stored yet. */
export type UnsavedChange = StorageChange & {
  /** When it was made, to recognize that something newer has been stored since. */
  at: string;
  /** The record before this tab changed it; undefined when the change created it. */
  base?: object | undefined;
};

const PREFIX = 'haostudy:unsaved:';
const ownKey = `${PREFIX}${Math.random().toString(36).slice(2)}`;

/**
 * Unsaved changes, kept synchronously in localStorage while they cannot be stored properly:
 * after a failed save and while the page is being hidden or closed. The next start replays them.
 * Files are too large for this and are left out; `write` reports whether everything fit.
 */
export const journal = {
  write(changes: readonly UnsavedChange[]): boolean {
    const entries = changes.filter((change) => change.table !== 'attachments');
    try {
      if (entries.length > 0) {
        localStorage.setItem(ownKey, JSON.stringify({ version: currentSchemaVersion(), entries }));
      } else localStorage.removeItem(ownKey);
      return entries.length === changes.length;
    } catch {
      return false;
    }
  },

  clear(): void {
    localStorage.removeItem(ownKey);
  },

  /** The changes that earlier sessions left behind, oldest first, in the current schema. */
  readAll(): UnsavedChange[] {
    const keys = Object.keys(localStorage).filter((key) => key.startsWith(PREFIX));
    const changes = keys.flatMap((key) => {
      try {
        const { version, entries } = JSON.parse(localStorage.getItem(key) ?? '') as {
          version: number;
          entries: UnsavedChange[];
        };
        return entries.map((entry) => ({
          ...entry,
          value: entry.value && migrateRecord(entry.table, entry.value, version),
          base: entry.base && migrateRecord(entry.table, entry.base, version),
        })) as UnsavedChange[];
      } catch {
        return [];
      }
    });
    return changes.toSorted((a, b) => a.at.localeCompare(b.at));
  },

  /** Called once the changes from `readAll` are queued again and journaled by this tab. */
  forgetOthers(): void {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX) && key !== ownKey) localStorage.removeItem(key);
    }
  },
};
