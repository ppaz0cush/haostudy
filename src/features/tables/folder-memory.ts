import type { Id } from '@/domain';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';

interface FolderMemory {
  /** Where the workspace opens. It can have been deleted since. */
  lastFolderId: Id | null;
  /** The table view that was open last, for each folder. */
  lastViewIds: Readonly<Record<Id, Id>>;
  /** Those that do not show the folders in them. */
  folded: readonly Id[];
}

/** What this browser remembers about the folders. */
export const useFolderMemory = createPersistedStore<FolderMemory>('folders', {
  lastFolderId: z.string().nullable().catch(null),
  lastViewIds: z.record(z.string(), z.string()).catch({}),
  folded: z.array(z.string()).catch([]),
});

export const setFolded = (ids: readonly Id[], isFolded: boolean): void =>
  useFolderMemory.setState(({ folded }) => ({
    folded: [...folded.filter((id) => !ids.includes(id)), ...(isFolded ? ids : [])],
  }));

export const rememberFolder = (folderId: Id, viewId: Id | undefined): void =>
  useFolderMemory.setState(({ lastViewIds }) => ({
    lastFolderId: folderId,
    ...(viewId && { lastViewIds: { ...lastViewIds, [folderId]: viewId } }),
  }));
