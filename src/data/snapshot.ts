import {
  COLLECTION_NAMES,
  STARTING_RECORDS,
  STARTING_TEMPLATE_TEXTS,
  STARTING_TEMPLATES,
} from '@/domain';
import { SPACE } from '@/shared/config/space';
import type { WorkspaceCollections, WorkspaceSnapshot } from '@/contract';
import type { CompleteSnapshot, UnsavedChange } from './gateway/types';
import { applyChanges, recognizeOwn } from './merge';
import { getGateway, persistence } from './persistence';
import { keyOf } from './record-key';
import { currentWorkspaceId } from './sync';

/** Everything as the user sees it: what is stored plus changes that could not be saved. */
export async function currentSnapshot(
  onFailure?: (change: UnsavedChange) => void,
): Promise<CompleteSnapshot> {
  await persistence.flush();
  const { missingFiles, ...stored } = await getGateway().exportAll();
  const unsaved = persistence.pending();
  if (unsaved.length === 0) return { ...stored, missingFiles };
  // Otherwise text would be in the backup twice when only the answer to a save got lost.
  const found = await getGateway().findRecords(currentWorkspaceId(), unsaved);
  const byKey = new Map(found.map((change) => [keyOf(change), change]));
  const changes = unsaved.map((change) => recognizeOwn(change, byKey.get(keyOf(change))!));
  return { ...applyChanges(stored, changes, onFailure), missingFiles };
}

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

/** What somebody who starts without content gets. */
export const startingSnapshot = (
  relationshipTypes: WorkspaceCollections['relationshipTypes'],
): WorkspaceSnapshot => {
  if (SPACE === 'tech' || SPACE === 'life') {
    const { fields, choices, folders, tableViews } = STARTING_RECORDS[SPACE];
    return emptySnapshot({
      relationshipTypes,
      fields: [...fields],
      choices: [...choices],
      folders: [...folders],
      tableViews: [...tableViews],
    });
  }
  return {
    ...emptySnapshot({ relationshipTypes, templates: [...STARTING_TEMPLATES] }),
    documents: [...STARTING_TEMPLATE_TEXTS],
  };
};
