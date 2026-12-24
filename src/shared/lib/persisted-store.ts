import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * A store for view state and preferences, kept in localStorage. Knowledge never goes here.
 * New keys may be added freely: missing ones fall back to `initial`. Raise `version` and pass
 * `migrate` only when an existing key changes its meaning.
 */
export function createPersistedStore<T extends object>(
  name: string,
  initial: T,
  options: {
    version?: number;
    migrate?: (old: unknown, version: number) => T;
    /** Changes made in one tab apply in all others at once. By default they do after a reload. */
    syncTabs?: boolean;
  } = {},
): UseBoundStore<StoreApi<T>> {
  const key = `haostudy:${name}`;
  const store = create<T>()(
    persist(() => initial, {
      name: key,
      version: options.version ?? 1,
      ...(options.migrate ? { migrate: options.migrate } : {}),
      merge: (stored, current) =>
        stored && typeof stored === 'object' ? { ...current, ...stored } : current,
    }),
  );
  if (options.syncTabs && typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === key) void store.persist.rehydrate();
    });
  }
  return store;
}
