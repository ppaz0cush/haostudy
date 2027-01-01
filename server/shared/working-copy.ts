import { TABLE_NAMES, type RecordChange, type TableName, type WireRecords } from '@/contract';
import type { Id, NumberedName, Space, Tx } from '@/domain';
import { spaceOf, type WorkspaceRow } from '../workspaces/workspaces';
import { versionAt, type Found } from './selection';

type AnyRecord = WireRecords[TableName];

/**
 * The records that a change needs, taken out of the database. The operations of the domain work with it as they do in
 * the app. They would silently do the wrong thing if something was missing, so asking for a table that was not
 * loaded fails.
 */
export class WorkingCopy implements Tx {
  readonly #workspace: WorkspaceRow;
  readonly #loaded = new Map<TableName, Map<Id, Found>>();
  readonly #records = new Map<TableName, Map<Id, AnyRecord>>();
  /** Names that were taken, so that these concepts got a number. */
  readonly numbered: NumberedName[] = [];

  constructor(
    workspace: WorkspaceRow,
    found: readonly (readonly [table: TableName, records: readonly Found[]])[],
  ) {
    this.#workspace = workspace;
    for (const table of TABLE_NAMES) this.#records.set(table, new Map());
    for (const [table, records] of found) {
      const loaded = this.#loaded.get(table) ?? new Map<Id, Found>();
      this.#loaded.set(table, loaded);
      for (const record of records) {
        loaded.set(record.id, record);
        this.#recordsOf(table).set(record.id, record.value);
      }
    }
  }

  get space(): Space {
    return spaceOf(this.#workspace);
  }

  /** Topics that were deleted by this change. Whoever has to know about earlier ones says so to the rules (`activity/load.ts`). */
  parentOfDeleted(topicId: Id): Id | null | undefined {
    return (this.#loaded.get('topics')?.get(topicId)?.value as WireRecords['topics'] | undefined)
      ?.parentId;
  }

  noteNumbered(name: NumberedName): void {
    this.numbered.push(name);
  }

  get<K extends TableName>(table: K, id: Id): WireRecords[K] | undefined {
    const record = this.#recordsOf(table).get(id);
    if (!record) this.#requireLoaded(table);
    return record;
  }

  list<K extends TableName>(table: K): WireRecords[K][] {
    this.#requireLoaded(table);
    return [...this.#recordsOf(table).values()];
  }

  put<K extends TableName>(table: K, record: WireRecords[K]): void {
    this.#recordsOf(table).set(record.id, record);
  }

  update<K extends TableName>(table: K, id: Id, patch: Partial<WireRecords[K]>): void {
    const record = this.get(table, id);
    if (record) this.put(table, { ...record, ...patch });
  }

  remove(table: TableName, id: Id): void {
    this.#recordsOf(table).delete(id);
  }

  /** How everything was before this change. */
  get before(): Pick<WorkingCopy, 'get'> {
    return {
      get: <K extends TableName>(table: K, id: Id) => {
        this.#requireLoaded(table);
        return this.#loaded.get(table)!.get(id)?.value as WireRecords[K] | undefined;
      },
    };
  }

  /** What is different now. Records that were written without changing are not part of it. */
  changes(): RecordChange[] {
    return TABLE_NAMES.flatMap((table) => {
      const before = this.#loaded.get(table) ?? new Map<Id, Found>();
      const now = this.#recordsOf(table);
      return [
        ...[...before.keys()]
          .filter((id) => !now.has(id))
          .map((id): RecordChange => ({ table, id, value: null })),
        ...[...now]
          .filter(([id, value]) => !isSameRecord(before.get(id)?.value, value))
          .map(([id, value]): RecordChange => ({ table, id, value })),
      ];
    });
  }

  /** The record as it is once everything is saved. */
  found<K extends TableName>(table: K, id: Id): Found<K> {
    const value = this.get(table, id);
    if (!value) throw new Error(`There is no "${id}" in "${table}"`);
    const before = this.#loaded.get(table)?.get(id);
    const isUnchanged = before && isSameRecord(before.value, value);
    const { id: workspaceId, revision } = this.#workspace;
    const { updatedAt = '' } = value as { updatedAt?: string };
    const saved = { workspaceId, revision: revision + 1, updatedAt };
    return {
      id,
      value,
      also: {},
      version: isUnchanged ? before.version : versionAt(table, saved),
    };
  }

  #recordsOf<K extends TableName>(table: K): Map<Id, WireRecords[K]> {
    return this.#records.get(table) as Map<Id, WireRecords[K]>;
  }

  #requireLoaded(table: TableName): void {
    if (!this.#loaded.has(table)) throw new Error(`"${table}" was not loaded for this change`);
  }
}

/** A changed value keeps the order of its fields, so comparing the text is enough. */
const isSame = (a: unknown, b: unknown): boolean =>
  a === b || (typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b));

/** Field by field, because making one text of a whole record takes long when it contains a long document. */
const isSameRecord = (a: AnyRecord | undefined, b: AnyRecord): boolean =>
  a === b ||
  (a !== undefined &&
    Object.keys({ ...a, ...b }).every((field) =>
      isSame(a[field as keyof AnyRecord], b[field as keyof AnyRecord]),
    ));

/** The part of a patch that makes a difference; null when there is none, so that nothing has to be saved. */
export function differing<T extends object, P extends Partial<T>>(record: T, patch: P): P | null {
  const changed = Object.entries(patch).filter(
    ([field, value]) => value !== undefined && !isSame(record[field as keyof T], value),
  );
  return changed.length > 0 ? (Object.fromEntries(changed) as P) : null;
}
