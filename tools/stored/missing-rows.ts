import type { DatabaseSync } from 'node:sqlite';
import { quoteName, readTables } from './tables.ts';

/** What refers to something that is not there. SQLite itself only counts it, and somebody has to find it. */
export function findMissingRows(db: DatabaseSync): string[] {
  const broken = db
    .prepare('SELECT DISTINCT "table", parent, fkid FROM pragma_foreign_key_check')
    .all() as { table: string; parent: string; fkid: number }[];
  if (broken.length === 0) return [];
  const keys = new Map(readTables(db).map(({ name, key }) => [name, key]));
  return broken.flatMap(({ table, parent, fkid }) => {
    const pairs = db
      .prepare('SELECT "from", "to" FROM pragma_foreign_key_list(?) WHERE id = ?')
      .all(table, fkid) as { from: string; to: string }[];
    const own = (keys.get(table) ?? []).map((name) => `child.${quoteName(name)}`);
    const wanted = pairs.map(({ from }) => `child.${quoteName(from)}`);
    const isParent = pairs.map(
      ({ from, to }) => `parent.${quoteName(to)} = child.${quoteName(from)}`,
    );
    const rows = db
      .prepare(
        `SELECT concat_ws(' ', ${own.join(', ')}) AS row, concat_ws(' ', ${wanted.join(', ')}) AS wanted
         FROM ${quoteName(table)} AS child
         WHERE ${wanted.map((column) => `${column} IS NOT NULL`).join(' AND ')}
           AND NOT EXISTS (SELECT 1 FROM ${quoteName(parent)} AS parent WHERE ${isParent.join(' AND ')})`,
      )
      .all() as { row: string; wanted: string }[];
    return rows.map((found) => `${table} ${found.row}: ${parent} ${found.wanted} is missing`);
  });
}
