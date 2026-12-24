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

function tryToStore(entries: UnsavedChange[]): boolean {
  const content: Entry = { version: currentSchemaVersion(), workspaceId: ownWorkspaceId, entries };
  try {
    localStorage.setItem(ownKey, JSON.stringify(content));
    return true;
  } catch {
    return false;
  }
}

/**
 * Unsaved changes, kept synchronously in localStorage while they cannot be stored properly:
 * after a failed save and while the page is being hidden or closed. The next start replays them.
 * New files are too large for this and are left out. When there is not enough space, the smallest
 * changes go first, so that a huge drawing cannot keep text from being secured. `write` reports
 * whether everything that matters fit.
 */
export const journal = {
  /** Names the workspace that the changes of this tab belong to. */
  open(workspaceId: string): void {
    ownWorkspaceId = workspaceId;
  },

  write(changes: readonly UnsavedChange[]): boolean {
    const isFile = ({ table, value }: UnsavedChange) => table === 'attachments' && value !== null;
    const entries = changes.filter((change) => !isFile(change));
    const isComplete = changes.every((change) => !isFile(change) || change.isDerived);
    if (entries.length === 0) localStorage.removeItem(ownKey);
    if (entries.length === 0 || tryToStore(entries)) return isComplete;
    const bySize = entries
      .map((entry) => ({ entry, size: JSON.stringify(entry).length }))
      .toSorted((a, b) => a.size - b.size)
      .map(({ entry }) => entry);
    while (bySize.pop() && bySize.length > 0) if (tryToStore(bySize)) break;
    return false;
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
