import { execFile } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { REPOSITORY } from './folder.ts';

export interface MigrationStatus {
  applied: { name: string; at: string }[];
  /** In this version of the code, but not in the database. */
  waiting: string[];
  /** In the database, but not in this version of the code: the data was written by a newer one. */
  unknown: string[];
}

export const hasTable = (db: DatabaseSync, name: string): boolean =>
  db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?").get(name) !==
  undefined;

const FOLDER = join(REPOSITORY, 'server/migrations');

export function readMigrations(db: DatabaseSync | null): MigrationStatus {
  const available = readdirSync(FOLDER)
    .filter((name) => name.endsWith('.sql'))
    .toSorted();
  const applied =
    db && hasTable(db, 'd1_migrations')
      ? (db.prepare('SELECT name, applied_at AS at FROM d1_migrations ORDER BY id').all() as {
          name: string;
          at: string;
        }[])
      : [];
  const names = applied.map(({ name }) => name);
  return {
    applied: applied.map(({ name, at }) => ({ name, at })),
    waiting: available.filter((name) => !names.includes(name)),
    unknown: names.filter((name) => !available.includes(name)),
  };
}

/**
 * Gives a copy that belongs to a command alone the tables of this version, because everything that reads expects them.
 * `readMigrations` still names the ones that are waiting where the copy comes from.
 */
export function updateCopy(db: DatabaseSync): void {
  const waiting = readMigrations(db).waiting.map((name) =>
    readFileSync(join(FOLDER, name), 'utf8'),
  );
  db.exec(['BEGIN;', ...waiting, 'COMMIT;'].join('\n'));
}

/** Each migration is applied completely or not at all. */
export const applyMigrations = (state: string): Promise<string> =>
  runWrangler(['d1', 'migrations', 'apply', 'haostudy', '--local', '--persist-to', state]);

/** Wrangler as it is installed in this repository. Fails with everything that it has said. */
async function runWrangler(words: readonly string[], cwd = REPOSITORY): Promise<string> {
  const wrangler = join(REPOSITORY, 'node_modules/wrangler/bin/wrangler.js');
  try {
    const { stdout } = await promisify(execFile)(process.execPath, [wrangler, ...words], {
      cwd,
      env: { ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false' },
      maxBuffer: 1024 ** 3,
    });
    return stdout;
  } catch (error) {
    const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
    throw new Error(`wrangler ${words.join(' ')} failed:\n${stdout}\n${stderr}`, { cause: error });
  }
}
