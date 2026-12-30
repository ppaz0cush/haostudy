import { z } from 'zod';
import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { SPACE } from '../config/space';

// As in src/contract/schemas.ts. This file can be the first one that checks something.
z.config({ jitless: true });

/** For the checks of what is remembered. */
export { z };

/**
 * View state is not worth an error: when the storage is full, it applies until the page is closed.
 * Otherwise the button that changed it would stop working half-way.
 */
const forgivingStorage = {
  getItem: (key: string) => localStorage.getItem(key),
  removeItem: (key: string) => localStorage.removeItem(key),
  setItem: (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      console.warn(error);
    }
  },
};

/** What is accepted for each key, and with `.catch(…)` what applies when nothing else does. */
export type Remembered<T extends object> = {
  [K in keyof T]-?: z.ZodCatch<z.ZodType<T[K]>>;
};

/** For a key that is an object itself: its parts fall back one by one as well. */
export const inParts = <T extends object>(
  checks: { [K in keyof T]-?: z.ZodType<T[K]> },
  initial: T,
): z.ZodCatch<z.ZodType<T>> => {
  const parts = Object.entries<z.ZodType>(checks).map(([key, check]) => [
    key,
    check.catch(initial[key as keyof T]),
  ]);
  return (z.object(Object.fromEntries(parts)) as unknown as z.ZodType<T>).catch(initial);
};

/**
 * A store for view state and preferences, kept in localStorage. Knowledge never goes here. Each workspace has its own, because filters, zoom and the like name what is
 * in it.
 *
 * It outlives the code: a later version finds what an earlier one has written, and the other way round after going
 * back. So everything is checked when it is read, and a key that is missing, damaged or unknown to this version gets
 * its fallback without touching the others. A key that changes its meaning gets a new name.
 */
export function createPersistedStore<T extends object>(
  name: string,
  remembered: Remembered<T>,
  options: {
    /** For what has the shape of stored records and is upgraded together with them. */
    version?: number;
    migrate?: (old: unknown, version: number) => unknown;
    /** Changes made in one tab apply in all others at once. By default they do after a reload. */
    syncTabs?: boolean;
    /** The same in both workspaces: for how the app looks, and what it is about. */
    isShared?: boolean;
  } = {},
): UseBoundStore<StoreApi<T>> {
  const key = `haostudy:${SPACE !== 'main' && !options.isShared ? `${SPACE}:` : ''}${name}`;
  const checked = z.object(remembered) as unknown as z.ZodType<T>;
  const store = create<T>()(
    persist(() => checked.parse({}), {
      name: key,
      version: options.version ?? 1,
      storage: createJSONStorage(() => forgivingStorage),
      ...(options.migrate ? { migrate: options.migrate } : {}),
      merge: (stored, current) =>
        stored && typeof stored === 'object' ? checked.parse(stored) : current,
    }),
  );
  if (options.syncTabs && typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === key) void store.persist.rehydrate();
    });
  }
  return store;
}
