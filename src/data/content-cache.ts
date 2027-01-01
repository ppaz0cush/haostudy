import { useEffect } from 'react';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { Id } from '@/domain';
import type { ContentTable, StoredRecords } from '@/contract';
import { getGateway, persistence } from './persistence';

export type ContentEntry<T> =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: T };

const CACHE_LIMIT = 150;
const LOADING = { status: 'loading' } as const;
const MISSING = { status: 'missing' } as const;

/** What undo needs, so it has to stay as well. */
let pinned: ReadonlySet<Id> = new Set();
export const pinContents = (ids: ReadonlySet<Id>): void => {
  pinned = ids;
};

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
        users.has(oldId) ||
        pinned.has(oldId) ||
        old.status === 'loading' ||
        persistence.get(table, oldId) !== undefined;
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
    if (unsaved) return set(id, { status: 'ready', value: unsaved });
    set(id, LOADING);
    try {
      const value = await getGateway().getContent(table, id);
      // An edit or another tab may have provided the content while it was loading.
      if (peek(id) !== LOADING) return;
      set(id, value ? { status: 'ready', value } : MISSING);
    } catch (error) {
      if (peek(id) !== LOADING) return;
      set(id, { status: 'error', message: error instanceof Error ? error.message : String(error) });
    }
  }

  /** Says that a component shows it, until the returned function is called. */
  function keep(id: Id): () => void {
    users.set(id, (users.get(id) ?? 0) + 1);
    return () => {
      const others = (users.get(id) ?? 1) - 1;
      if (others > 0) users.set(id, others);
      else users.delete(id);
    };
  }

  const get = (id: Id): Value | undefined => {
    const entry = peek(id);
    return entry?.status === 'ready' ? entry.value : undefined;
  };

  return {
    load,
    get,
    /** Whether this tab shows it, or did a moment ago. Then it has to follow what others save. */
    isKnown: (id: Id): boolean => peek(id) !== undefined,
    /** Shows what this tab has changed. */
    put(id: Id, value: Value): void {
      set(id, { status: 'ready', value });
    },
    /** Replaces cached content with a newer version that this tab did not write. */
    receive(id: Id, value: Value | null): void {
      if (peek(id)) set(id, value ? { status: 'ready', value } : MISSING);
    },
    /** Without an id there is nothing to load, and the content is reported as missing. */
    use(id: Id | null): Entry {
      const entry = useEntries((state) => (id ? state.entries.get(id) : MISSING));
      const isCached = entry !== undefined;
      useEffect(() => (id ? keep(id) : undefined), [id]);
      useEffect(() => {
        if (id && !isCached) void load(id);
      }, [id, isCached]);
      return entry ?? LOADING;
    },
    /**
     * Several at once, for somebody who needs all of them. `ids` has to stay the same array, and so does what is returned: whatever is made of it is not
     * made again with every key. What has failed before is tried again.
     */
    useAll(ids: readonly Id[]): Entry[] {
      const entries = useEntries(
        useShallow((state) => ids.map((id) => state.entries.get(id) ?? LOADING)),
      );
      useEffect(() => {
        const leave = ids.map(keep);
        for (const id of ids) void load(id);
        return () => leave.forEach((leaveOne) => leaveOne());
      }, [ids]);
      return entries;
    },
  };
}
