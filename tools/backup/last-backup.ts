import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Connection } from '@/data/server/connection';
import { createServerGateway } from '@/data/server/gateway';
import type { DataFolder } from '../data/folder.ts';
import { openRuntime } from '../data/runtime.ts';
import { withServer } from '../data/server.ts';

const lastBackup = z.object({ at: z.string(), file: z.string() });
export type LastBackup = z.infer<typeof lastBackup>;

const fileIn = (home: string): string => join(home, 'last-backup.json');

/** When everything in a place was in a good backup the last time. `health` warns when that is too long ago. */
export function readLastBackup(home: string): LastBackup | null {
  try {
    return lastBackup.parse(JSON.parse(readFileSync(fileIn(home), 'utf8')));
  } catch {
    return null;
  }
}

export function noteBackup(home: string, backup: LastBackup): void {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  writeFileSync(fileIn(home), `${JSON.stringify(backup, null, 2)}\n`);
}

const SETTING = 'last-backup.at';

/** The app reminds of a missing backup, and would do so without a reason if it did not know about this one. */
export async function tellApp(connection: Connection, at: string): Promise<void> {
  const { loadSettings, saveSettings } = createServerGateway(connection);
  const known = (await loadSettings())[SETTING];
  if (typeof known !== 'string' || known < at) await saveSettings({ [SETTING]: at });
}

/** For the app on this computer. While it is running, nothing else may write into its database. */
export async function tellStoppedApp({ path, state }: DataFolder): Promise<void> {
  const last = readLastBackup(path);
  if (!last) return;
  const runtime = await openRuntime(state);
  try {
    await withServer(runtime, (connection) => tellApp(connection, last.at));
  } finally {
    await runtime.close();
  }
}
