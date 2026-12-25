import type { UnsavedChange } from '../gateway/types';
import { currentSchemaVersion, migrateChange } from '../migrations';

const PREFIX = 'haostudy:unsaved:';
const ownKey = `${PREFIX}${Math.random().toString(36).slice(2)}`;
let ownWorkspaceId = '';
/** What this start could not recover, by key. */
const leftOut = new Map<string, string>();

export interface JournalEntry {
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
  const content: JournalEntry = {
    version: currentSchemaVersion(),
    workspaceId: ownWorkspaceId,
    entries,
  };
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

  /** Exactly as it was written, for when it cannot be understood. */
  readRaw(): { key: string; text: string }[] {
    const keys = Object.keys(localStorage).filter((key) => key.startsWith(PREFIX));
    return keys.map((key) => ({ key, text: localStorage.getItem(key) ?? '' }));
  },

  /** What earlier sessions left behind, in the current schema. */
  readAll(): JournalContent[] {
    return this.readRaw().flatMap(({ key, text }) => {
      try {
        const { version, workspaceId, entries } = JSON.parse(text) as JournalEntry;
        const changes = entries.map((entry) => migrateChange(entry, version));
        // The first version did not note the workspace, and only knew one.
        return [{ key, workspaceId: workspaceId ?? ownWorkspaceId, changes }];
      } catch (error) {
        // It stays, because a later version may understand it.
        console.warn(error);
        return [];
      }
    });
  },

  /** Whether another tab left changes to the current workspace that the next start may recover. */
  hasLeftovers(): boolean {
    return this.readAll().some(
      ({ key, workspaceId }) =>
        key !== ownKey &&
        workspaceId === ownWorkspaceId &&
        leftOut.get(key) !== localStorage.getItem(key),
    );
  },

  /** Call once the changes are safe. Those in `except` stay for a later attempt. */
  forget(contents: readonly JournalContent[], except?: ReadonlySet<UnsavedChange>): void {
    for (const { key, workspaceId, changes } of contents) {
      const entries = changes.filter((change) => except?.has(change));
      if (entries.length === 0) {
        localStorage.removeItem(key);
        continue;
      }
      const text = JSON.stringify({ version: currentSchemaVersion(), workspaceId, entries });
      try {
        localStorage.setItem(key, text);
      } catch {
        // Without space for the shorter one, the longer one stays.
      }
      leftOut.set(key, localStorage.getItem(key) ?? '');
    }
  },
};
