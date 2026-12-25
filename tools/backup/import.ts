import type { D1Database } from '@cloudflare/workers-types';
import { readBackup } from '@/data/backup';
import { fitSnapshot } from '@/data/fit-snapshot';
import { createServerGateway } from '@/data/server/gateway';
import { Refusal } from '../command.ts';
import type { DataFolder } from '../data/folder.ts';
import { applyMigrations } from '../data/migrations.ts';
import { openRuntime } from '../data/runtime.ts';
import { withServer } from '../data/server.ts';

export interface Imported {
  /** Names of files that the backup should have. */
  missingFiles: string[];
  /** What had to be changed so that the data follows the rules of the database, in words for the user. */
  repairs: string[];
}

/** Brings the present data of a backup (`data.json`) into an empty folder, in the same way as Settings does. */
export async function importBackup(file: Blob, { state }: DataFolder): Promise<Imported> {
  const { missingFiles, ...backup } = await readBackup(file).catch((error: Error) => {
    throw new Refusal(error.message);
  });
  const { snapshot, repairs } = fitSnapshot(backup);
  await applyMigrations(state);
  const runtime = await openRuntime(state);
  try {
    await withServer(runtime, (connection) => createServerGateway(connection).replaceAll(snapshot));
    await storeSettings(runtime.db, 'settings' in backup ? (backup.settings as object) : {});
  } finally {
    await runtime.close();
  }
  return { missingFiles, repairs };
}

async function storeSettings(db: D1Database, settings: object): Promise<void> {
  const statement = db.prepare('INSERT INTO settings (name, value, updated_at) VALUES (?, ?, ?)');
  const now = new Date().toISOString();
  const rows = Object.entries(settings).map(([name, value]) =>
    statement.bind(name, JSON.stringify(value), now),
  );
  if (rows.length > 0) await db.batch(rows);
}
