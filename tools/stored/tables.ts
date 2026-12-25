import type { DatabaseSync } from 'node:sqlite';

/** Who may use the app. It belongs to one installation and is never part of a backup or a comparison. */
export const PRIVATE_TABLES: readonly string[] = ['sessions', 'credentials', 'failed_sign_ins'];

/** Which migrations were applied. Wrangler writes it. */
export const MIGRATIONS_TABLE = 'd1_migrations';

export interface Table {
  name: string;
  columns: string[];
  /** The columns of the primary key. */
  key: string[];
}

/** All tables in the order in which they were created, so that a table comes after what it refers to. */
export function readTables(db: DatabaseSync): Table[] {
  const names = db
    .prepare(
      String.raw`SELECT name FROM sqlite_schema WHERE type = 'table'
        AND name NOT LIKE 'sqlite\_%' ESCAPE '\' AND name NOT LIKE '\_cf\_%' ESCAPE '\' ORDER BY rowid`,
    )
    .all() as { name: string }[];
  return names.map(({ name }) => {
    const columns = db.prepare('SELECT name, pk FROM pragma_table_info(?)').all(name) as {
      name: string;
      pk: number;
    }[];
    return {
      name,
      columns: columns.map((column) => column.name),
      key: columns
        .filter(({ pk }) => pk > 0)
        .toSorted((a, b) => a.pk - b.pk)
        .map((column) => column.name),
    };
  });
}

/** A name in SQL, whatever it contains. */
export const quoteName = (name: string): string => `"${name.replaceAll('"', '""')}"`;

export const countRows = (db: DatabaseSync, table: string): number =>
  Number(db.prepare(`SELECT count(*) AS n FROM ${quoteName(table)}`).get()!.n);

/** The rows of every table that a backup contains. */
export const countAll = (db: DatabaseSync): Record<string, number> =>
  Object.fromEntries(
    readTables(db)
      .filter(({ name }) => !PRIVATE_TABLES.includes(name))
      .map(({ name }) => [name, countRows(db, name)]),
  );
