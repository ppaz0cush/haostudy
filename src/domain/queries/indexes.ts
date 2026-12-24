import type { Id } from '../entities/common';

/** Groups entities by one or more keys, e.g. questions by each of their concept ids. */
export function indexBy<T>(
  items: Iterable<T>,
  getKeys: (item: T) => readonly Id[],
): ReadonlyMap<Id, readonly T[]> {
  const index = new Map<Id, T[]>();
  for (const item of items) {
    for (const key of getKeys(item)) {
      const list = index.get(key);
      if (list) list.push(item);
      else index.set(key, [item]);
    }
  }
  return index;
}
