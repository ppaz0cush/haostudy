import {
  isContentTable,
  MAX_RECORD_BYTES,
  PARENTS_FIRST,
  type TableName,
  type WireRecord,
} from '@/contract';
import { SUBPAGE_SCOPES, type Id } from '@/domain';
import { DEFINITIONS } from './definitions';
import { SQL } from './statements';

/** A parameter can have 2 MB. */
export const MAX_PARAMETER_BYTES = MAX_RECORD_BYTES;

const encoder = new TextEncoder();
/**
 * How many bytes a text has at most. A character has three at most. Counting them takes time, so it is only done for
 * long texts.
 */
export const maxByteLength = (text: string): number =>
  text.length * 3 <= MAX_PARAMETER_BYTES ? text.length * 3 : encoder.encode(text).length;

/** Records as JSON lists that each fit into one parameter. */
export function toJsonLists(records: readonly unknown[]): string[] {
  const lists: string[][] = [[]];
  let size = 0;
  for (const record of records) {
    const text = JSON.stringify(record);
    const bytes = maxByteLength(text) + 1;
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

/** Records of one table in the form in which the statements take them. */
interface Packed {
  records: readonly WireRecord[];
  /** Empty for documents and drawings, see `statements.ts`. */
  lists: readonly string[];
}

export const pack = (table: TableName, records: readonly WireRecord[]): Packed => ({
  records,
  lists: isContentTable(table) ? [] : toJsonLists(records),
});

/** Stores records without their lists. Everything they refer to must exist already. */
export function putRecords(
  { db, workspaceId, revision, actor }: Target,
  table: TableName,
  { records, lists }: Packed,
): D1PreparedStatement[] {
  const put = db.prepare(SQL[table].put);
  return isContentTable(table)
    ? records.map((record) => put.bind(workspaceId, revision, actor, ...valuesOf(table, record)))
    : lists.map((list) => put.bind(workspaceId, revision, list));
}

const valuesOf = (table: TableName, record: WireRecord): unknown[] =>
  Object.entries(DEFINITIONS[table].fields).map(([name, { kind }]) => {
    const value: unknown = record[name as keyof WireRecord];
    return kind === 'json' && value !== null ? JSON.stringify(value) : value;
  });

/** Stores the lists of records, such as the topics of a concept. */
export const putLists = (
  { db, workspaceId }: Pick<Target, 'db' | 'workspaceId'>,
  table: TableName,
  { lists }: Packed,
): D1PreparedStatement[] =>
  lists.flatMap((list) =>
    SQL[table].putLists.map((sql) => db.prepare(sql).bind(workspaceId, list)),
  );

/** Nothing refers to these except lists, which are taken care of first. */
const LEAVES: readonly TableName[] = [
  'savedViews',
  'attempts',
  'boardNodes',
  'boardFrames',
  'relationships',
  'templates',
  'practiceResults',
  'choices',
  'tableViews',
];

/**
 * What is left on a subpage of records that do not exist, see `0007_subpages.sql`. Whatever exists and still names
 * a deleted subpage stays, so that the database refuses it. Parameters: workspace, JSON list of ids of subpages.
 */
const LEFT_ON_SUBPAGES = ([...SUBPAGE_SCOPES, 'savedViews'] as const).flatMap((name) => {
  const { table, fields } = DEFINITIONS[name];
  const list = fields.subpageIds;
  return list?.kind === 'ids'
    ? [
        `DELETE FROM ${list.table} WHERE workspace_id = ?1 AND ${list.item} IN (SELECT value FROM json_each(?2))
         AND NOT EXISTS (SELECT 1 FROM ${table} t WHERE t.workspace_id = ?1 AND t.id = ${list.owner})`,
      ]
    : [];
});

/**
 * Stores and deletes records in an order in which no reference is ever broken. When a record refers to something
 * that does not exist afterwards, the database refuses the whole batch.
 */
export function writeRecords(
  target: Target,
  changes: readonly { table: TableName; id: Id; value: WireRecord | null }[],
): D1PreparedStatement[] {
  const { db, workspaceId } = target;
  const byTable = Map.groupBy(changes, ({ table }) => table);
  const stored = new Map<TableName, Packed>();
  const removed = new Map<TableName, string[]>();
  for (const [table, group] of byTable) {
    const values = group.flatMap(({ value }) => (value ? [value] : []));
    const ids = group.flatMap(({ id, value }) => (value ? [] : [id]));
    if (values.length > 0) stored.set(table, pack(table, values));
    if (ids.length > 0) removed.set(table, toJsonLists(ids));
  }
  const inOrder = PARENTS_FIRST.filter((table) => stored.has(table));
  const run = (sql: string, list: string) => db.prepare(sql).bind(workspaceId, list);
  const remove = (table: TableName) =>
    (removed.get(table) ?? []).map((list) => run(SQL[table].remove, list));

  return [
    ...PARENTS_FIRST.flatMap((table) => [
      ...(stored.get(table)?.lists ?? []).flatMap((list) =>
        SQL[table].trimLists.map((sql) => run(sql, list)),
      ),
      ...(removed.get(table) ?? []).flatMap((list) =>
        SQL[table].removeLists.map((sql) => run(sql, list)),
      ),
    ]),
    ...LEAVES.flatMap(remove),
    ...inOrder.flatMap((table) => putRecords(target, table, stored.get(table)!)),
    ...inOrder.flatMap((table) => putLists(target, table, stored.get(table)!)),
    ...(removed.get('subpages') ?? []).flatMap((list) =>
      LEFT_ON_SUBPAGES.map((sql) => run(sql, list)),
    ),
    ...PARENTS_FIRST.toReversed()
      .filter((table) => !LEAVES.includes(table))
      .flatMap(remove),
  ];
}
