import type { UnsavedChange } from '../gateway/types';
import { currentSchemaVersion, migrateRecord } from '../migrations';

const PREFIX = 'haostudy:unsaved:';
const ownKey = `${PREFIX}${Math.random().toString(36).slice(2)}`;
let ownWorkspaceId = '';

interface Entry {
  version: number;
  workspaceId?: string;
  entries: UnsavedChange[];
}

export interface JournalContent {
  /** Identifies what was read; pass it to `forget` once the changes are safe. */
  key: string;
  workspaceId: string;
  changes: UnsavedChange[];
}

/**
 * Unsaved changes, kept synchronously in localStorage while they cannot be stored properly:
 * after a failed save and while the page is being hidden or closed. The next start replays them.
 * Files are too large for this and are left out; `write` reports whether everything fit.
 */
export const journal = {
  /** Names the workspace that the changes of this tab belong to. */
  open(workspaceId: string): void {
    ownWorkspaceId = workspaceId;
  },

  write(changes: readonly UnsavedChange[]): boolean {
    const entries = changes.filter((change) => change.table !== 'attachments');
    try {
      if (entries.length > 0) {
        const content: Entry = {
          version: currentSchemaVersion(),
          workspaceId: ownWorkspaceId,
          entries,
        };
        localStorage.setItem(ownKey, JSON.stringify(content));
      } else localStorage.removeItem(ownKey);
      return entries.length === changes.length;
    } catch {
      return false;
    }
  },

  clear(): void {
    localStorage.removeItem(ownKey);
  },

  /** What earlier sessions left behind, in the current schema. */
  readAll(): JournalContent[] {
    const keys = Object.keys(localStorage).filter((key) => key.startsWith(PREFIX));
    return keys.flatMap((key) => {
      try {
        const { version, workspaceId, entries } = JSON.parse(
          localStorage.getItem(key) ?? '',
        ) as Entry;
        const changes = entries.map((entry) => ({
          ...entry,
          value: entry.value && migrateRecord(entry.table, entry.value, version),
          base: entry.base && migrateRecord(entry.table, entry.base, version),
        })) as UnsavedChange[];
        // The first version did not note the workspace, and only knew one.
        return [{ key, workspaceId: workspaceId ?? ownWorkspaceId, changes }];
      } catch {
        return [];
      }
    });
  },

  /** Whether another tab left changes to the current workspace. */
  hasLeftovers(): boolean {
    return this.readAll().some(
      ({ key, workspaceId }) => key !== ownKey && workspaceId === ownWorkspaceId,
    );
  },

  forget(contents: readonly JournalContent[]): void {
    for (const { key } of contents) localStorage.removeItem(key);
  },
};
