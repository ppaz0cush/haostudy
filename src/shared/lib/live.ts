import { useSyncExternalStore } from 'react';
import type { StoreApi } from 'zustand';

/** A value that can be passed around and still be read live, e.g. by content of a popover. */
export interface Live<T> {
  get: () => T;
  subscribe: (listener: () => void) => () => void;
}

/** `select` must return a stored value, not a newly created object. */
export const live = <S, T>(
  store: Pick<StoreApi<S>, 'getState' | 'subscribe'>,
  select: (state: S) => T,
): Live<T> => ({
  get: () => select(store.getState()),
  subscribe: (listener) => store.subscribe(listener),
});

/** For a picker with which something is added to several records, whatever they have. */
export const NOTHING_CHOSEN: Live<readonly never[]> = {
  get: () => NONE,
  subscribe: () => () => {},
};
const NONE: readonly never[] = [];

export const useLive = <T>(value: Live<T>): T => useSyncExternalStore(value.subscribe, value.get);
