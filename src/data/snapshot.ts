import { COLLECTION_NAMES } from '@/domain';
import type { WorkspaceCollections, WorkspaceSnapshot } from './gateway/types';
import { getGateway, persistence } from './persistence';

/** Everything as the user sees it: what is stored plus changes that are not saved yet. */
export async function currentSnapshot(): Promise<WorkspaceSnapshot> {
  const stored = await getGateway().exportAll();
  const tables: Record<string, Map<string, unknown>> = Object.fromEntries(
    Object.entries({
      ...stored.collections,
      documents: stored.documents,
      attachments: stored.attachments,
    }).map(([name, records]) => [name, new Map(records.map((record) => [record.id, record]))]),
  );
  for (const { table, id, value } of persistence.pending()) {
    if (value) tables[table]?.set(id, value);
    else tables[table]?.delete(id);
  }
  const { documents, attachments, ...collections } = Object.fromEntries(
    Object.entries(tables).map(([name, records]) => [name, [...records.values()]]),
  );
  return { collections, documents, attachments } as unknown as WorkspaceSnapshot;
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
  attachments: [],
});
