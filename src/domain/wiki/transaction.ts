import type { Id } from '../entities/common';
import { isSame } from '../same';
import type { WikiChange, WikiRecords, WikiTable, WikiTables } from './records';

/** Reads and changes the records of the Wiki as one step. */
export interface WikiTx {
  get<K extends WikiTable>(table: K, id: Id): WikiTables[K] | undefined;
  list<K extends WikiTable>(table: K): WikiTables[K][];
  put<K extends WikiTable>(table: K, record: WikiTables[K]): void;
  remove(table: WikiTable, id: Id): void;
}

export function startWikiTx(records: WikiRecords): { tx: WikiTx; changes: () => WikiChange[] } {
  const changed = new Map<string, WikiChange>();
  const keyOf = (table: WikiTable, id: Id) => `${table}/${id}`;
  const set = (table: WikiTable, id: Id, after: object | undefined) => {
    const before = records[table].get(id);
    changed.set(keyOf(table, id), { table, id, before, after } as WikiChange);
  };
  const tx: WikiTx = {
    get(table, id) {
      const change = changed.get(keyOf(table, id));
      return (change ? change.after : records[table].get(id)) as never;
    },
    list(table) {
      const all = new Map<Id, object>(records[table]);
      for (const change of changed.values()) {
        if (change.table !== table) continue;
        if (change.after) all.set(change.id, change.after);
        else all.delete(change.id);
      }
      return [...all.values()] as never;
    },
    put: (table, record) => set(table, record.id, record),
    remove: (table, id) => set(table, id, undefined),
  };
  return {
    tx,
    changes: () => [...changed.values()].filter(({ before, after }) => !isSame(before, after)),
  };
}

/**
 * The opposite of a step, as far as it is still possible. Only what the step has changed goes back, so that something that was
 * written since, such as the time of the last change, stays.
 */
export function revertWiki(records: WikiRecords, changes: readonly WikiChange[]): WikiChange[] {
  return changes.flatMap(({ table, id, before, after }): WikiChange[] => {
    const now = records[table].get(id);
    let next: object | undefined = before;
    if (before && after) {
      if (!now) return [];
      const fields = Object.keys(before).filter(
        (key) => !isSame(before[key as never], after[key as never]),
      );
      next = { ...now, ...Object.fromEntries(fields.map((key) => [key, before[key as never]])) };
    } else if (before && now) return [];
    return [{ table, id, before: now, after: next } as WikiChange];
  });
}
