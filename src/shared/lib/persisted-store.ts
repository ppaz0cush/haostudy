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
  options: { version?: number; migrate?: (old: unknown, version: number) => T } = {},
): UseBoundStore<StoreApi<T>> {
  return create<T>()(
    persist(() => initial, {
      name: `haostudy:${name}`,
      version: options.version ?? 1,
      ...(options.migrate ? { migrate: options.migrate } : {}),
      merge: (stored, current) =>
        stored && typeof stored === 'object' ? { ...current, ...stored } : current,
    }),
  );
}
