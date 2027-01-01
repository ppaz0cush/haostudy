import { ApiError } from '../http/errors';

/** Who may use the app, and what is going on at the moment. It belongs to one installation, so it never leaves it. */
const PRIVATE = [
  'sessions',
  'ai_tokens',
  'credentials',
  'known_browsers',
  'failed_sign_ins',
  'remembered_answers',
  'uploads',
  'public_links',
  'render_passes',
] as const;
export const PRIVATE_TABLES: readonly string[] = PRIVATE;

/** What the search (`search/texts.ts`) and “Used in” (`uses/table.ts`) have prepared from the records. They make it again wherever it is missing. */
const DERIVED = ['search_texts', 'search_progress', 'uses', 'uses_progress'] as const;
export const DERIVED_TABLES: readonly string[] = DERIVED;

/** The user reads about each of them in every backup, so the compiler asks for the words (`tools/backup/write.ts`). */
export type NotCopiedTable = (typeof PRIVATE | typeof DERIVED)[number];

/** What a copy of the data does without. */
export const NOT_COPIED_TABLES: readonly string[] = [...PRIVATE_TABLES, ...DERIVED_TABLES];

/** Bytes arrive as a list of numbers. */
export type Value = string | number | null | number[];

export interface TablePage {
  columns: string[];
  rows: Value[][];
  /** The key of the last row, for the next page. Null when there is nothing more. */
  next: Value[] | null;
}

/** Everything that is needed to create the same empty database, in the right order. */
export async function readSchema(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare(
      String.raw`SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite\_%' ESCAPE '\'
        AND name NOT LIKE '\_cf\_%' ESCAPE '\' ORDER BY rowid`,
    )
    .all<{ sql: string }>();
  return results.map(({ sql }) => sql);
}

const quote = (name: string): string => `"${name.replaceAll('"', '""')}"`;

/** The rows of a table exactly as they are stored, in the order of their key. */
export async function readTablePage(
  db: D1Database,
  table: string,
  after: readonly unknown[],
  limit: number,
): Promise<TablePage> {
  // Only a name in exactly this spelling. Everywhere else, SQLite takes “Credentials” for “credentials”, and the list does not.
  const { results: columns } = await db
    .prepare(
      `SELECT c.name, c.pk FROM sqlite_schema t JOIN pragma_table_info(t.name) c
       WHERE t.type = 'table' AND t.name = ?1`,
    )
    .bind(table)
    .all<{ name: string; pk: number }>();
  if (columns.length === 0 || NOT_COPIED_TABLES.includes(table)) {
    throw new ApiError('not_found', `There is no table “${table}” that can be read`);
  }
  const key = columns.filter(({ pk }) => pk > 0).toSorted((a, b) => a.pk - b.pk);
  if (after.length > 0 && after.length !== key.length) {
    throw new ApiError('bad_request', `The key of “${table}” has ${key.length} parts`);
  }
  const order = key.map(({ name }) => quote(name)).join(', ');
  const marks = after.map((_, index) => `?${index + 2}`).join(', ');
  const rows = await db
    .prepare(
      `SELECT * FROM ${quote(table)} ${marks && `WHERE (${order}) > (${marks})`} ORDER BY ${order} LIMIT ?1`,
    )
    .bind(limit, ...after)
    .raw<Value[]>();
  const last = rows.length === limit ? rows.at(-1)! : null;
  return {
    columns: columns.map(({ name }) => name),
    rows,
    next: last && key.map((column) => last[columns.indexOf(column)]!),
  };
}
