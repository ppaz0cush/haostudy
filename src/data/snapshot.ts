import { COLLECTION_NAMES } from '@/domain';
import type { WorkspaceCollections, WorkspaceSnapshot } from './gateway/types';
import { resolveChange } from './merge';
import { getGateway, persistence } from './persistence';

/** Everything as the user sees it: what is stored plus changes that are not saved yet. */
export async function currentSnapshot(): Promise<WorkspaceSnapshot> {
  const { collections, documents, drawings, attachments } = await getGateway().exportAll();
  const tables = Object.fromEntries(
    Object.entries({ ...collections, documents, drawings, attachments }).map(([name, records]) => [
      name,
      new Map<string, unknown>(records.map((record) => [record.id, record])),
    ]),
  );
  for (const change of persistence.pending()) {
    const records = tables[change.table];
    const value = resolveChange(change, records?.get(change.id) as typeof change.value);
    if (value) records?.set(change.id, value);
    else records?.delete(change.id);
  }
  const {
    documents: allDocuments,
    drawings: allDrawings,
    attachments: allAttachments,
    ...others
  } = Object.fromEntries(
    Object.entries(tables).map(([name, records]) => [name, [...records.values()]]),
  );
  return {
    collections: others,
    documents: allDocuments,
    drawings: allDrawings,
    attachments: allAttachments,
  } as unknown as WorkspaceSnapshot;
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
