import { PARENTS_FIRST, type TableName, type WireRecord } from '@/contract';
import type { Id } from '@/domain';
import { DEFINITIONS } from './definitions';
import { SQL } from './statements';

/** A parameter can have 2 MB. This leaves room for a record that is a little larger than it seems. */
export const MAX_PARAMETER_BYTES = 1_900_000;

const encoder = new TextEncoder();
/** Counting exactly takes time, so it is only done for long texts. A character has three bytes at most. */
export const byteLength = (text: string): number =>
  text.length * 3 <= MAX_PARAMETER_BYTES ? text.length : encoder.encode(text).length;

/** Records as JSON lists that each fit into one parameter. */
export function toJsonLists(records: readonly unknown[]): string[] {
  const lists: string[][] = [[]];
  let size = 0;
  for (const record of records) {
    const text = JSON.stringify(record);
    const bytes = byteLength(text) + 1;
    if (size > 0 && size + bytes > MAX_PARAMETER_BYTES) {
      lists.push([]);
      size = 0;
    }
    lists.at(-1)!.push(text);
    size += bytes;
  }
  return lists.filter((list) => list.length > 0).map((list) => `[${list.join(',')}]`);
}

interface Target {
  db: D1Database;
  workspaceId: string;
  revision: number;
  /** Who writes. */
  actor: string;
}

/** Stores records without their lists. Everything they refer to must exist already. */
export function putRecords(
  { db, workspaceId, revision, actor }: Target,
  table: TableName,
  list: string,
): D1PreparedStatement {
  const author = DEFINITIONS[table].hasAuthor ? [actor] : [];
  return db.prepare(SQL[table].put).bind(workspaceId, list, revision, ...author);
}

/** Stores the lists of records, such as the topics of a concept. */
export const putLists = (
  { db, workspaceId }: Pick<Target, 'db' | 'workspaceId'>,
  table: TableName,
  list: string,
): D1PreparedStatement[] =>
  SQL[table].putLists.map((sql) => db.prepare(sql).bind(workspaceId, list));

/** Nothing refers to these except lists, which are taken care of first. */
const LEAVES: readonly TableName[] = [
  'savedViews',
  'questionReviews',
  'boardNodes',
  'relationships',
];

/**
 * Stores and deletes records in an order in which no reference is ever broken. When a record refers to something
 * that does not exist afterwards, the database refuses the whole batch.
 */
export function writeRecords(
  target: Target,
  changes: readonly { table: TableName; id: Id; value: WireRecord | null }[],
): D1PreparedStatement[] {
  const { db, workspaceId } = target;
  const listsOf = (isRemoval: boolean) => {
    const byTable = Map.groupBy(
      changes.filter(({ value }) => (value === null) === isRemoval),
      ({ table }) => table,
    );
    const lists = new Map(
      [...byTable].map(([table, group]) => [
        table,
        toJsonLists(group.map(({ id, value }) => value ?? id)),
      ]),
    );
    return (table: TableName) => lists.get(table) ?? [];
  };
  const stored = listsOf(false);
  const removed = listsOf(true);
  const run = (sql: string, list: string) => db.prepare(sql).bind(workspaceId, list);
  const remove = (table: TableName) => removed(table).map((list) => run(SQL[table].remove, list));

  return [
    ...PARENTS_FIRST.flatMap((table) => [
      ...stored(table).flatMap((list) => SQL[table].trimLists.map((sql) => run(sql, list))),
      ...removed(table).flatMap((list) => SQL[table].removeLists.map((sql) => run(sql, list))),
    ]),
    ...LEAVES.flatMap(remove),
    ...PARENTS_FIRST.flatMap((table) =>
      stored(table).map((list) => putRecords(target, table, list)),
    ),
    ...PARENTS_FIRST.flatMap((table) =>
      stored(table).flatMap((list) => putLists(target, table, list)),
    ),
    ...PARENTS_FIRST.toReversed()
      .filter((table) => !LEAVES.includes(table))
      .flatMap(remove),
  ];
}
