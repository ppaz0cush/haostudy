import type { TableName, WireRecords } from '@/contract';
import type { Id, LinkMatch } from '@/domain';
import { DEFINITIONS } from '../records/definitions';
import { SQL } from '../records/statements';

/** Part of another query, because asking for it first would be one more trip to the database. */
export const CURRENT_WORKSPACE = "(SELECT id FROM workspaces WHERE status = 'current')";

/**
 * Names the content of the record in the row `t`. A revision alone would not do: when all data is replaced, for
 * example by a backup, the revisions start again.
 */
export const VERSION = "t.revision || '-' || substr(t.workspace_id, 5, 8)";

/**
 * A drawing is stored once more as soon as a browser has made its picture. Nobody has changed it then, and an AI that has
 * just drawn it can go on.
 */
export const versionIn = (table: TableName): string =>
  table === 'drawings' ? 't.updated_at' : VERSION;

/** The same for a record that is saved with this revision. */
export const versionAt = (
  table: TableName,
  {
    workspaceId,
    revision,
    updatedAt,
  }: Record<'workspaceId' | 'updatedAt', string> & { revision: number },
): string => (table === 'drawings' ? updatedAt : `${revision}-${workspaceId.slice(4, 12)}`);

/** Says something about the row `t`. Each value belongs to one "?". */
export interface Condition {
  sql: string;
  values: readonly (string | number)[];
}

/** Values that only the database knows. Asking for them first would be one more trip. */
export interface Subquery {
  select: string;
  values: readonly (string | number)[];
}

const NEVER: Condition = { sql: 'false', values: [] };

export const allOf = (conditions: readonly Condition[]): Condition => ({
  sql: conditions.map(({ sql }) => `(${sql})`).join(' AND ') || 'true',
  values: conditions.flatMap(({ values }) => values),
});

/**
 * Any number of values is one parameter, because a statement can only have 100. `column` never comes from a
 * request.
 */
export function isOneOf(
  column: string,
  values: readonly (string | number)[] | Subquery,
): Condition {
  if ('select' in values) return { sql: `${column} IN (${values.select})`, values: values.values };
  if (values.length === 0) return NEVER;
  return { sql: `${column} IN (SELECT value FROM json_each(?))`, values: [JSON.stringify(values)] };
}

/** The records whose list of ids has at least one of these, for example the concepts of a topic. */
export function refersTo<K extends TableName>(
  table: K,
  list: keyof WireRecords[K] & string,
  ids: readonly Id[],
): Condition {
  const field = DEFINITIONS[table].fields[list];
  if (field?.kind !== 'ids') throw new Error(`"${table}.${list}" is not a list of ids`);
  const { sql, values } = isOneOf(field.item, ids);
  return {
    sql: `t.id IN (SELECT ${field.owner} FROM ${field.table}
          WHERE workspace_id = ${CURRENT_WORKSPACE} AND ${sql})`,
    values,
  };
}

/** What `matchLinks` says in the app. */
export function matchesLinks<K extends TableName>(
  table: K,
  list: keyof WireRecords[K] & string,
  ids: readonly Id[] | undefined,
  match: LinkMatch,
): Condition[] {
  if (match === 'empty' || match === 'filled') {
    const field = DEFINITIONS[table].fields[list];
    if (field?.kind !== 'ids') throw new Error(`"${table}.${list}" is not a list of ids`);
    const some = `t.id IN (SELECT ${field.owner} FROM ${field.table} WHERE workspace_id = ${CURRENT_WORKSPACE})`;
    return [{ sql: match === 'filled' ? some : `NOT ${some}`, values: [] }];
  }
  if (!ids) return [];
  const { sql, values } = refersTo(table, list, ids);
  return [{ sql: match === 'any' ? sql : `NOT ${sql}`, values }];
}

/** What finds records by the id of another one. */
const INDEXES = {
  relationships_by_source: { table: 'relationships', column: 'source_id' },
  relationships_by_target: { table: 'relationships', column: 'target_id' },
  board_nodes_once_per_board: { table: 'board_nodes', column: 'board_id' },
  board_nodes_by_concept: { table: 'board_nodes', column: 'concept_id' },
  board_frames_by_board: { table: 'board_frames', column: 'board_id' },
  question_reviews_by_question: { table: 'question_reviews', column: 'question_id' },
  attempts_by_question: { table: 'attempts', column: 'question_id' },
  practice_results_by_concept: { table: 'practice_results', column: 'concept_id' },
} as const;

/**
 * Records that belong to these others. The database has no statistics, believes that a workspace has only a few
 * records of each kind, and likes to read all of them. Asking an index for the ids first prevents that, and naming it
 * makes sure.
 */
export function belongsTo(
  ids: readonly Id[] | Subquery,
  index: keyof typeof INDEXES,
  ...more: readonly (keyof typeof INDEXES)[]
): Condition {
  if ('length' in ids && ids.length === 0) return NEVER;
  const parts = [index, ...more].map((name) => {
    const { table, column } = INDEXES[name];
    const { sql, values } = isOneOf(`i.${column}`, ids);
    return {
      sql: `SELECT i.id FROM ${table} i INDEXED BY ${name}
            WHERE i.workspace_id = ${CURRENT_WORKSPACE} AND ${sql}`,
      values,
    };
  });
  return {
    sql: `t.id IN (${parts.map(({ sql }) => sql).join(' UNION ALL ')})`,
    values: parts.flatMap(({ values }) => values),
  };
}

/** Records of the current workspace. */
export interface Selection<K extends TableName = TableName> {
  table: K;
  condition: Condition;
  /** What follows the condition, such as the order. */
  rest?: string;
  /** Something small from other records, such as a title, by name. That is cheaper than loading those. */
  also?: Readonly<Record<string, string>>;
  /** When the condition is nothing but these ids, so that several selections can become one. */
  ids?: readonly Id[];
}

export const select = <K extends TableName>(
  table: K,
  condition: Condition,
  rest = '',
): Selection<K> => ({ table, condition, rest });

export const all = <K extends TableName>(table: K): Selection<K> => select(table, allOf([]));

/** For what is certain not to exist yet, such as the nodes of a board that is about to be created. */
export const none = <K extends TableName>(table: K): Selection<K> => withIds(table, []);

export const withIds = <K extends TableName>(table: K, ids: readonly Id[] = []): Selection<K> => ({
  ...select(table, isOneOf('t.id', ids)),
  ids,
});

/**
 * For an answer that programs get about a record: the compiler reports a new field that it lacks. `Hidden` are the names of those that
 * programs do not need, or that have another name for them.
 */
export type Complete<K extends TableName, Hidden extends keyof WireRecords[K] = never> = Record<
  Exclude<keyof WireRecords[K], Hidden>,
  unknown
> &
  Record<string, unknown>;

/** A record together with the name of its content. */
export interface Found<K extends TableName = TableName> {
  id: Id;
  version: string;
  value: WireRecords[K];
  /** What the selection has asked for in addition. */
  also: Readonly<Record<string, string>>;
}

interface Row extends Record<string, string> {
  id: Id;
  version: string;
  record: string;
}

export const prepareSelection = (
  db: D1Database,
  { table, condition: { sql, values }, rest = '', also = {} }: Selection,
): D1PreparedStatement =>
  db
    .prepare(
      `SELECT t.id, ${versionIn(table)} AS version, ${SQL[table].record} AS record
       ${Object.entries(also)
         .map(([name, expression]) => `, ${expression} AS ${name}`)
         .join('')} FROM ${DEFINITIONS[table].table} t
       WHERE t.workspace_id = ${CURRENT_WORKSPACE} AND (${sql}) ${rest}`,
    )
    .bind(...values);

export const parseRows = <K extends TableName>(result: D1Result | undefined): Found<K>[] =>
  ((result?.results ?? []) as Row[]).map(({ id, version, record, ...also }) => ({
    id,
    version,
    value: JSON.parse(record) as WireRecords[K],
    also,
  }));
