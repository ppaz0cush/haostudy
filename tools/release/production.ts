import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';
import {
  forWrangler,
  makeImportable,
  quote,
  type ImportableBackup,
  type Size,
} from './importable.ts';
import type { Wrangler } from './wrangler.ts';

const DATABASE = 'haostudy';
/** Private, and apart from the files of the app. */
const BACKUPS = 'haostudy-backups';
/**
 * The user may save something between the export and the comparison. Nobody tells him that a release begins, so he goes on
 * writing: within some minutes, there is a pause that is long enough.
 */
const ATTEMPTS = 15;
const PAUSE = 15_000;

/** The values of a row, each written as SQL, so that nothing is rounded or changed on the way. */
export type ExactRow = Readonly<Record<string, string>>;
/** A statement can have 100,000 bytes, and the longest title of a page needs 4,000. */
const ROWS_AT_ONCE = 20;

export interface StoredBackup {
  path: string;
  /** What is in it, as SQL. */
  statements: readonly string[];
  tables: number;
  rows: number;
}

/** Everything that a release does and asks at Cloudflare. */
export function createProduction(wrangler: Wrangler, pause = PAUSE) {
  async function ask<T>(...questions: string[]): Promise<T[][]> {
    const sql = questions.join(';\n');
    const said = await wrangler('d1', 'execute', DATABASE, '--remote', '--json', '--command', sql);
    return (JSON.parse(said) as { results: T[] }[]).map(({ results }) => results);
  }

  async function exportExactly(folder: string): Promise<ImportableBackup> {
    const file = join(folder, 'export.sql');
    for (let attempt = 1; ; attempt++) {
      const options = ['--remote', '-y', '--compatibility', 'sqlite3_cli_only', '--output', file];
      await wrangler('d1', 'export', DATABASE, ...options);
      const backup = makeImportable(await readFile(file, 'utf8'));
      const answers = await ask<Size>(...backup.checks.map(({ question }) => question));
      const different = backup.checks.filter(
        ({ answer }, index) =>
          answer.rows !== answers[index]?.[0]?.rows || answer.bytes !== answers[index][0].bytes,
      );
      if (different.length === 0) return backup;
      if (attempt === ATTEMPTS) {
        const names = different.map(({ answer }) => answer.name).join(', ');
        throw new Error(
          `The copy of the database is not the same as the database, in: ${names}. Somebody was probably writing all the time. Nothing was changed. Start the release again in a quiet moment.`,
        );
      }
      await wait(pause);
    }
  }

  return {
    /** What answers requests now. Nothing before the first release. */
    async currentVersion(): Promise<string | null> {
      try {
        const said = await wrangler('deployments', 'status', '--json');
        const { versions } = JSON.parse(said) as { versions: { version_id: string }[] };
        return versions[0]?.version_id ?? null;
      } catch (error) {
        if (/code: 10007|has no deployments/.test(String(error))) return null;
        throw error;
      }
    },

    /** Which database a version of the app works with. Null when Cloudflare does not say it. */
    async databaseOf(version: string): Promise<string | null> {
      const said = await wrangler('versions', 'view', version, '--json');
      const { resources } = JSON.parse(said) as {
        resources?: { bindings?: { type: string; id?: string; database_id?: string }[] };
      };
      const database = resources?.bindings?.find(({ type }) => type === 'd1');
      return database?.id ?? database?.database_id ?? null;
    },

    async appliedMigrations(): Promise<string[]> {
      const [tables] = await ask("SELECT name FROM sqlite_master WHERE name = 'd1_migrations'");
      if (!tables?.length) return [];
      const [rows] = await ask<{ name: string }>('SELECT name FROM d1_migrations ORDER BY id');
      return rows!.map(({ name }) => name);
    },

    /** Everything that the database consists of, except for what Cloudflare and SQLite have in each. */
    async readSchema(): Promise<{ name: string; sql: string }[]> {
      const [entries] = await ask<{ name: string; sql: string }>(
        String.raw`SELECT name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND name <> 'd1_migrations'
          AND name NOT LIKE 'sqlite\_%' ESCAPE '\' AND name NOT LIKE '\_cf\_%' ESCAPE '\'`,
      );
      return entries!;
    },

    async readRows(table: string, condition = 'true'): Promise<ExactRow[]> {
      const [columns] = await ask<{ name: string }>(
        `SELECT name FROM pragma_table_info('${table}')`,
      );
      if (columns!.length === 0) throw new Error(`There is no table ${table}.`);
      const values = columns!.map(({ name }) => `quote(${quote(name)}) AS ${quote(name)}`);
      const [rows] = await ask<ExactRow>(
        `SELECT ${values.join(', ')} FROM ${table} WHERE ${condition} ORDER BY 1`,
      );
      return rows!;
    },

    /** Leaves a row alone that is there already. */
    async addRows(table: string, rows: readonly ExactRow[]): Promise<void> {
      for (let at = 0; at < rows.length; at += ROWS_AT_ONCE) {
        const some = rows.slice(at, at + ROWS_AT_ONCE);
        const columns = Object.keys(some[0]!);
        const values = some.map(
          (row) => `(${columns.map((name) => forWrangler(row[name]!)).join(', ')})`,
        );
        await ask(
          `INSERT INTO ${table} (${columns.map(quote).join(', ')}) VALUES ${values.join(', ')} ON CONFLICT DO NOTHING`,
        );
      }
    },

    /** `sql` comes from `createPasswordSql`. */
    async setPassword(sql: string): Promise<void> {
      await ask(...sql.split('\n').map((statement) => statement.replace(/;$/, '')));
    },

    /** Names the state of the database at this moment. Cloudflare can go back to it for seven days. */
    async bookmark(): Promise<string> {
      const said = await wrangler('d1', 'time-travel', 'info', DATABASE, '--json');
      return (JSON.parse(said) as { bookmark: string }).bookmark;
    },

    /** Copies the database into the storage for backups, where it stays until somebody deletes it. */
    async backUp(name: string): Promise<StoredBackup> {
      const folder = await mkdtemp(join(tmpdir(), 'haostudy-'));
      try {
        const { statements, checks } = await exportExactly(folder);
        const file = join(folder, 'database.sql.gz');
        await writeFile(file, gzipSync(statements.join('\n')));
        const path = `${BACKUPS}/${name}.sql.gz`;
        await wrangler('r2', 'object', 'put', path, '--remote', '--file', file);
        const tables = checks.slice(1).map(({ answer }) => answer);
        return {
          path,
          statements,
          tables: tables.length,
          rows: tables.reduce((sum, { rows }) => sum + rows, 0),
        };
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    },

    async applyMigrations(): Promise<void> {
      await wrangler('d1', 'migrations', 'apply', DATABASE, '--remote');
    },

    /** Never creates a database or storage: after a typing mistake, the app would start with an empty one. */
    async deploy(message: string): Promise<{ startUpTime: string | null }> {
      const said = await wrangler('deploy', '--x-provision=false', '--message', message);
      return { startUpTime: /Worker Startup Time: (.+)/.exec(said)?.[1]?.trim() ?? null };
    },
  };
}

export type Production = ReturnType<typeof createProduction>;
