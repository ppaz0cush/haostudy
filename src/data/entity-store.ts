import { create } from 'zustand';
import {
  COLLECTION_NAMES,
  type CollectionName,
  type Collections,
  type EntityChange,
  type Id,
  type NumberedName,
  type Tx,
} from '@/domain';
import type { WorkspaceCollections } from '@/contract';

export type EntityState = { readonly [K in CollectionName]: ReadonlyMap<Id, Collections[K]> };

const emptyState = (): EntityState =>
  Object.fromEntries(COLLECTION_NAMES.map((name) => [name, new Map()])) as unknown as EntityState;

/**
 * All metadata, in memory. Read it in components with `useEntities((state) => state.concepts)`.
 * Records and maps are immutable; change them only through `transact`.
 */
export const useEntities = create<EntityState>()(emptyState);

export function replaceEntities(collections: WorkspaceCollections): void {
  useEntities.setState(
    Object.fromEntries(
      COLLECTION_NAMES.map((name) => [
        name,
        new Map((collections[name] ?? []).map((entity) => [entity.id, entity])),
      ]),
    ) as unknown as EntityState,
  );
}

/** What topics were in that were deleted since the app was opened, here or elsewhere (`Tx.parentOfDeleted`). */
const parentsOfDeleted = new Map<Id, Id | null>();

/** Publishes changes in one update, so components never see a half-applied operation. */
export function applyEntityChanges(
  changes: readonly Pick<EntityChange, 'collection' | 'id' | 'after'>[],
): void {
  const state = useEntities.getState();
  const next: Partial<Record<CollectionName, Map<Id, unknown>>> = {};
  for (const { collection, id, after } of changes) {
    const entities = (next[collection] ??= new Map<Id, unknown>(state[collection]));
    const topic = after || collection !== 'topics' ? undefined : state.topics.get(id);
    if (topic) parentsOfDeleted.set(id, topic.parentId);
    if (after) entities.set(id, after);
    else entities.delete(id);
  }
  useEntities.setState(next as unknown as Partial<EntityState>);
}

export interface RecordingTx extends Tx {
  /** What the operation changed so far, compared with the state it started from. */
  changes: () => EntityChange[];
  /** Names that were taken, so that these concepts got a number. */
  numbered: readonly NumberedName[];
}

/** Collects writes on top of the current state. Nothing is visible until they are applied. */
export function createRecordingTx(state: EntityState = useEntities.getState()): RecordingTx {
  const writes = new Map<CollectionName, Map<Id, unknown>>();
  const numbered: NumberedName[] = [];
  const written = (collection: CollectionName) => {
    const existing = writes.get(collection);
    if (existing) return existing;
    const created = new Map<Id, unknown>();
    writes.set(collection, created);
    return created;
  };

  const tx: RecordingTx = {
    get: <K extends CollectionName>(collection: K, id: Id) => {
      const pending = writes.get(collection);
      return (pending?.has(id) ? pending.get(id) : state[collection].get(id)) as
        Collections[K] | undefined;
    },
    list: <K extends CollectionName>(collection: K) => {
      const pending = writes.get(collection);
      if (!pending) return [...state[collection].values()] as Collections[K][];
      const merged = new Map<Id, unknown>(state[collection]);
      for (const [id, entity] of pending) {
        if (entity) merged.set(id, entity);
        else merged.delete(id);
      }
      return [...merged.values()] as Collections[K][];
    },
    put: (collection, entity) => {
      written(collection).set(entity.id, entity);
    },
    update: (collection, id, patch) => {
      const current = tx.get(collection, id);
      // The record may have been deleted in another tab in the meantime.
      if (current) written(collection).set(id, { ...current, ...patch });
    },
    remove: (collection, id) => {
      written(collection).set(id, undefined);
    },
    parentOfDeleted: (topicId) =>
      state.topics.get(topicId)?.parentId ?? parentsOfDeleted.get(topicId),
    numbered,
    noteNumbered: (name) => void numbered.push(name),
    changes: () =>
      [...writes].flatMap(([collection, entities]) =>
        [...entities].flatMap(([id, after]) => {
          const before = state[collection].get(id);
          return before === after ? [] : [{ collection, id, before, after } as EntityChange];
        }),
      ),
  };
  return tx;
}
