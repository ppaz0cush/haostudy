import type { TableName } from '@/contract';
import { DEFINITIONS } from '../records/definitions';
import {
  allOf,
  CURRENT_WORKSPACE,
  parseRows,
  prepareSelection,
  type Condition,
  type Found,
  type Selection,
} from './selection';

export interface PageRequest {
  limit: number;
  offset: number;
}

export interface Page<T> {
  items: T[];
  total: number;
  next: number | null;
  /** Something can be missing, because the search has not prepared all texts yet (`search/texts.ts`). */
  isIncomplete?: true;
}

export function toPage<T>(items: T[], total: number, offset: number, isComplete = true): Page<T> {
  const end = offset + items.length;
  const next = items.length > 0 && end < total ? end : null;
  return { items, total, next, ...(isComplete ? {} : { isIncomplete: true }) };
}

interface List<K extends TableName, T> extends PageRequest {
  table: K;
  conditions?: readonly Condition[];
  /** What has to stand in front of a statement with these conditions, in the same batch. */
  before?: readonly D1PreparedStatement[];
  /** Has to be unambiguous. Otherwise a record could be on two pages, or on none. */
  order: string;
  also?: Selection['also'];
  /** Whether all texts are prepared, if a condition asks for words. */
  isComplete?: boolean;
  convert: (found: Found<K>) => T;
}

/** One page of the records that meet all conditions. */
export async function listPage<K extends TableName, T>(
  db: D1Database,
  {
    table,
    conditions = [],
    before = [],
    order,
    also,
    isComplete,
    limit,
    offset,
    convert,
  }: List<K, T>,
): Promise<Page<T>> {
  const { sql, values } = allOf(conditions);
  const matching = `FROM ${DEFINITIONS[table].table} t WHERE t.workspace_id = ${CURRENT_WORKSPACE} AND ${sql}`;
  const results = await db.batch([
    ...before,
    db.prepare(`SELECT count(*) AS total ${matching}`).bind(...values),
    // Only the records of this page are put together, instead of all before sorting.
    prepareSelection(db, {
      table,
      also,
      condition: {
        sql: `t.id IN (SELECT t.id ${matching} ORDER BY ${order} LIMIT ? OFFSET ?)`,
        values: [...values, limit, offset],
      },
      rest: `ORDER BY ${order}`,
    }),
  ]);
  const [counted, found] = results.slice(before.length);
  const [{ total } = { total: 0 }] = (counted?.results ?? []) as { total: number }[];
  const items = parseRows<K>(found).map(convert);
  return toPage(items, total, offset, isComplete);
}
