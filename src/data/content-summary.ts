import type { WorkspaceCollections, WorkspaceSize } from '@/contract';
import { COLLECTION_NAMES, type IsoDateTime } from '@/domain';
import { useEntities } from './entity-store';

export interface ContentSummary extends WorkspaceSize {
  relationships: number;
  /** When something was changed or practiced last. Null when there is nothing in it. */
  changedAt: IsoDateTime | null;
}

/** What tells the user which of two sets of data is the right one. */
export const summarize = (collections: WorkspaceCollections): ContentSummary => ({
  concepts: collections.concepts.length,
  relationships: collections.relationships.length,
  questions: collections.questions.length,
  boards: collections.boards.length,
  changedAt: lastChangeIn(collections),
});

export function summarizeCurrent(): ContentSummary {
  const state = useEntities.getState();
  return summarize(
    Object.fromEntries(
      COLLECTION_NAMES.map((name) => [name, [...state[name].values()]]),
    ) as unknown as WorkspaceCollections,
  );
}

type Dated = Partial<Record<'updatedAt' | 'reviewedAt', unknown>>;

export function lastChangeIn(tables: object): IsoDateTime | null {
  let latest = '';
  for (const [table, records] of Object.entries(tables) as [string, readonly Dated[]][]) {
    // An empty workspace has kinds of connection as well, so they say nothing about the work of the user.
    if (table === 'relationshipTypes') continue;
    for (const { updatedAt, reviewedAt } of records) {
      const date = String(updatedAt ?? reviewedAt ?? '');
      if (date > latest) latest = date;
    }
  }
  return latest || null;
}
