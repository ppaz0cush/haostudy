import { isContentTable, PARENTS_FIRST, type TableName } from '@/contract';
import {
  DEFINITIONS,
  stillExists,
  UNUSED_LISTS,
  type Field,
  type ListField,
  type RecordDefinition,
} from './definitions';

/**
 * All SQL for records. Lists of records are passed as one JSON parameter and taken apart by SQLite, for two
 * reasons: a statement can have 100 parameters only, and a request on Cloudflare has 10 ms of CPU, which building
 * thousands of objects would use up. For the same reason SQLite returns records as finished JSON.
 *
 * Documents and drawings are different: their text is JSON already and can be long. Packing it into JSON once more
 * takes too much time, so they are written one by one, with a parameter for each value.
 */

/** The record in the row `t` as JSON, with its fields always in the same order. */
function recordExpression({ fields }: RecordDefinition): string {
  const parts = Object.entries(fields).map(([name, field]) => `'${name}', ${expressionOf(field)}`);
  return `json_object(${parts.join(', ')})`;
}

function expressionOf(field: Field): string {
  switch (field.kind) {
    case 'value':
      return `t.${field.column}`;
    case 'boolean':
      return `json(iif(t.${field.column}, 'true', 'false'))`;
    case 'json':
      return `json(t.${field.column})`;
    default:
      return listOf(field);
  }
}

const listOf = (field: ListField): string =>
  `json((SELECT json_group_array(l.${field.item} ORDER BY l.position) FROM ${field.table} l
    WHERE l.workspace_id = t.workspace_id AND l.${field.owner} = t.id AND ${stillExists(field)}))`;

/** What a column gets from the record in the row `r` of `json_each`. */
const columnsOf = ({ fields }: RecordDefinition): [column: string, source: string][] =>
  Object.entries(fields).flatMap(([name, field]): [string, string][] => {
    if (field.kind === 'ids') return [];
    const source = `r.value->${field.kind === 'json' ? '' : '>'}'$.${name}'`;
    return [[field.column, field.kind === 'json' ? `nullif(${source}, 'null')` : source]];
  });

const listsOf = ({ fields }: RecordDefinition) =>
  Object.entries(fields).flatMap(([name, field]) =>
    field.kind === 'ids' ? [{ name, field }] : [],
  );

/** Within the list `name` of the record in the row `r`. */
const itemsOf = (name: string) => `json_each(r.value, '$.${name}') l`;
const RECORD_ID = `r.value->>'$.id'`;

interface TableSql {
  /** Parameters: workspace, JSON list of ids. */
  read: string;
  /** Parameters: workspace, id after which to go on, number of records. */
  page: string;
  /** The record in the row `t`. */
  record: string;
  /**
   * Parameters: workspace, revision, JSON list of records. For documents and drawings: workspace, revision, who writes,
   * and the fields of one record in the order of its definition.
   */
  put: string;
  /** Parameters: workspace, JSON list of records. */
  putLists: string[];
  /** Removes what is no longer in the lists. Parameters: workspace, JSON list of records. */
  trimLists: string[];
  /** Parameters: workspace, JSON list of ids. */
  removeLists: string[];
  /** Parameters: workspace, JSON list of ids. */
  remove: string;
}

function putFor(definition: RecordDefinition, isContent: boolean): string {
  const columns = columnsOf(definition);
  const names = columns.map(([column]) => column);
  const written = ['revision', ...(isContent ? ['written_by'] : []), ...names];
  const source = isContent
    ? `VALUES (?1, ?2, ?3, ${names.map((_, index) => `?${index + 4}`).join(', ')})`
    : `SELECT ?1, ?2, ${columns.map(([, value]) => value).join(', ')} FROM json_each(?3) r WHERE true`;
  return `INSERT INTO ${definition.table} (workspace_id, ${written.join(', ')}) ${source}
    ON CONFLICT (workspace_id, id) DO UPDATE SET ${written
      .filter((name) => name !== 'id')
      .map((name) => `${name} = excluded.${name}`)
      .join(', ')}`;
}

function sqlFor(records: TableName): TableSql {
  const definition = DEFINITIONS[records];
  const isContent = isContentTable(records);
  const { table } = definition;
  const record = recordExpression(definition);
  const select = `SELECT t.id, t.revision, ${record} AS record FROM ${table} t WHERE t.workspace_id = ?1`;
  return {
    read: `${select} AND t.id IN (SELECT value FROM json_each(?2))`,
    page: `${select} AND t.id > ?2 ORDER BY t.id LIMIT ?3`,
    record,
    put: putFor(definition, isContent),
    putLists: listsOf(definition).map(({ name, field }) => {
      // Rows that are the same already are not written: the number of written rows per day is limited.
      return `INSERT INTO ${field.table} (workspace_id, ${field.owner}, ${field.item}, position)
        SELECT ?1, ${RECORD_ID}, l.value, l.key
        FROM json_each(?2) r, ${itemsOf(name)} WHERE true
        ON CONFLICT DO UPDATE SET ${field.item} = excluded.${field.item}, position = excluded.position
        WHERE ${field.item} IS NOT excluded.${field.item} OR position IS NOT excluded.position`;
    }),
    trimLists: listsOf(definition).map(
      ({ name, field }) => `DELETE FROM ${field.table} WHERE workspace_id = ?1
        AND ${field.owner} IN (SELECT ${RECORD_ID} FROM json_each(?2) r)
        AND (${field.owner}, ${field.item}) NOT IN (SELECT ${RECORD_ID}, l.value FROM json_each(?2) r, ${itemsOf(name)})`,
    ),
    removeLists: [
      ...listsOf(definition).map(({ field }) => field),
      ...(UNUSED_LISTS[records] ?? []),
    ].map(
      (list) =>
        `DELETE FROM ${list.table} WHERE workspace_id = ?1 AND ${list.owner} IN (SELECT value FROM json_each(?2))`,
    ),
    remove: `DELETE FROM ${table} WHERE workspace_id = ?1 AND id IN (SELECT value FROM json_each(?2))`,
  };
}

export const SQL = Object.fromEntries(PARENTS_FIRST.map((name) => [name, sqlFor(name)])) as Record<
  TableName,
  TableSql
>;
