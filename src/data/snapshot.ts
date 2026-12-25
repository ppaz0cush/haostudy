import { COLLECTION_NAMES } from '@/domain';
import type { WorkspaceCollections, WorkspaceSnapshot } from '@/contract';
import type { UnsavedChange } from './gateway/types';
import { applyChanges } from './merge';
import { getGateway, persistence } from './persistence';

/** Everything as the user sees it: what is stored plus changes that are not saved yet. */
export const currentSnapshot = async (
  onFailure?: (change: UnsavedChange) => void,
): Promise<WorkspaceSnapshot> =>
  applyChanges(await getGateway().exportAll(), persistence.pending(), onFailure);

/** A workspace without content, except for the given collections. */
export const emptySnapshot = (
  collections: Partial<WorkspaceCollections> = {},
): WorkspaceSnapshot => ({
  collections: {
    ...(Object.fromEntries(
      COLLECTION_NAMES.map((name) => [name, []]),
    ) as unknown as WorkspaceCollections),
    ...collections,
  },
  documents: [],
  drawings: [],
  attachments: [],
});
