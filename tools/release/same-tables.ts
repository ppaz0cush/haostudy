import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import type { Production } from './production.ts';
import type { MigrationFile } from './try-migrations.ts';

type Schema = readonly { name: string; sql: string }[];

function schemaAfter(migrations: readonly MigrationFile[]): Schema {
  const database = new DatabaseSync(':memory:');
  try {
    for (const { sql } of migrations) database.exec(sql);
    return database
      .prepare(
        String.raw`SELECT name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite\_%' ESCAPE '\'`,
      )
      .all() as unknown as Schema;
  } finally {
    database.close();
  }
}

/** Without comments and blanks, which Cloudflare may leave out. */
const comparable = (schema: Schema): Record<string, string> =>
  Object.fromEntries(
    schema
      .map(({ name, sql }) => [name, sql.replaceAll(/--.*$/gm, '').replaceAll(/\s+/g, '')] as const)
      .toSorted(([a], [b]) => (a < b ? -1 : 1)),
  );

/** Cloudflare only notes the names of migrations. Fails when one of them was changed after it had been applied. */
export async function requireTables(
  database: Pick<Production, 'readSchema'>,
  migrations: readonly MigrationFile[],
): Promise<void> {
  const [present, wanted] = [await database.readSchema(), schemaAfter(migrations)].map(comparable);
  if (isDeepStrictEqual(present, wanted)) return;
  throw new Error(
    'The tables in the new database are not those of this version. Probably a migration was changed after it had been applied there. Delete the new database, create another one, and prepare it again: docs/deployment.md, "A new database".',
  );
}
