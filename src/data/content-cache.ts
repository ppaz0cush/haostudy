import { useEffect } from 'react';
import { create } from 'zustand';
import type { Id } from '@/domain';
import type { ContentTable, StoredRecords } from './gateway/types';
import { getGateway, persistence } from './persistence';

export type ContentEntry<T> =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      value: T;
      /** Changes when the content was replaced from outside, e.g. by another tab. */
      externalRevision: number;
    };

const CACHE_LIMIT = 150;
const LOADING = { status: 'loading' } as const;
const MISSING = { status: 'missing' } as const;

/** Content that is loaded when it is shown, and kept while it is among the recently used. */
export function createContentCache<K extends ContentTable>(table: K) {
  type Value = StoredRecords[K];
  type Entry = ContentEntry<Value>;

  const useEntries = create<{ entries: ReadonlyMap<Id, Entry> }>()(() => ({ entries: new Map() }));
  /** How many components show a record. Dropping one of those would load it again at once. */
  const users = new Map<Id, number>();
  const peek = (id: Id) => useEntries.getState().entries.get(id);

  /** Stores an entry as the most recently used one and drops the least recently used. */
  function set(id: Id, entry: Entry): void {
    const entries = new Map(useEntries.getState().entries);
    entries.delete(id);
    entries.set(id, entry);
    for (const [oldId, old] of entries) {
      if (entries.size <= CACHE_LIMIT) break;
      const isNeeded =
        users.has(oldId) || old.status === 'loading' || persistence.get(table, oldId) !== undefined;
      if (!isNeeded) entries.delete(oldId);
    }
    useEntries.setState({ entries });
  }

  /** Loads content into the cache unless it is there. Also useful to prefetch. */
  async function load(id: Id): Promise<void> {
    const existing = peek(id);
    if (existing && existing.status !== 'error') return;
    // A change that waits to be saved, e.g. one recovered after a crash, is newer than storage.
    const unsaved = persistence.get(table, id)?.value as Value | null | undefined;
    if (unsaved) return set(id, { status: 'ready', value: unsaved, externalRevision: 0 });
    set(id, LOADING);
    try {
      const value = await getGateway().getContent(table, id);
      // An edit or another tab may have provided the content while it was loading.
      if (peek(id) !== LOADING) return;
      set(id, value ? { status: 'ready', value, externalRevision: 0 } : MISSING);
    } catch (error) {
      if (peek(id) !== LOADING) return;
      set(id, { status: 'error', message: error instanceof Error ? error.message : String(error) });
    }
  }

  const get = (id: Id): Value | undefined => {
    const entry = peek(id);
    return entry?.status === 'ready' ? entry.value : undefined;
  };

  return {
    load,
    get,
    /** Shows what this tab has changed. */
    put(id: Id, value: Value): void {
      const existing = peek(id);
      const externalRevision = existing?.status === 'ready' ? existing.externalRevision : 0;
      set(id, { status: 'ready', value, externalRevision });
    },
    /** Replaces cached content with a newer version that this tab did not write. */
    receive(id: Id, value: Value | null): void {
      const existing = peek(id);
      if (!existing) return;
      const externalRevision = existing.status === 'ready' ? existing.externalRevision + 1 : 0;
      set(id, value ? { status: 'ready', value, externalRevision } : MISSING);
    },
    /** Without an id there is nothing to load, and the content is reported as missing. */
    use(id: Id | null): Entry {
      const entry = useEntries((state) => (id ? state.entries.get(id) : MISSING));
      const isCached = entry !== undefined;
      useEffect(() => {
        if (!id) return;
        users.set(id, (users.get(id) ?? 0) + 1);
        return () => {
          const others = (users.get(id) ?? 1) - 1;
          if (others > 0) users.set(id, others);
          else users.delete(id);
        };
      }, [id]);
      useEffect(() => {
        if (id && !isCached) void load(id);
      }, [id, isCached]);
      return entry ?? LOADING;
    },
  };
}
