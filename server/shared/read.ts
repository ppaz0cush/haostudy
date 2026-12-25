import type { TableName } from '@/contract';
import type { Id } from '@/domain';
import { notFound } from './references';
import { parseRows, prepareSelection, withIds, type Found, type Selection } from './selection';

type AllFound<S extends Record<string, Selection>> = { [N in keyof S]: Found<S[N]['table']>[] };

/** Reads several selections at once, so that all of them show the same moment. */
export async function read<S extends Record<string, Selection>>(
  db: D1Database,
  selections: S,
): Promise<AllFound<S>> {
  const entries = Object.entries(selections);
  const results = await db.batch(entries.map(([, selection]) => prepareSelection(db, selection)));
  const found = entries.map(([name], index) => [name, parseRows(results[index])] as const);
  return Object.fromEntries(found) as AllFound<S>;
}

export async function readRecord<K extends TableName>(
  db: D1Database,
  table: K,
  id: Id,
): Promise<Found<K>> {
  const {
    found: [found],
  } = await read(db, { found: withIds(table, [id]) });
  if (!found) throw notFound(table, id);
  return found;
}
