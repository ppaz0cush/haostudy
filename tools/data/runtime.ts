import type { R2Bucket } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { persistedIn, SERVER_CONFIG } from './folder.ts';

export interface Runtime {
  db: D1Database;
  files: R2Bucket;
  close: () => Promise<void>;
}

/**
 * The database and the files of a folder, through the same runtime that the app uses. It creates them when they do not
 * exist. Several runtimes can read the same folder at the same time.
 */
export async function openRuntime(state: string): Promise<Runtime> {
  const { env, dispose } = await getPlatformProxy<{ DB: D1Database; FILES: R2Bucket }>({
    configPath: SERVER_CONFIG,
    persist: { path: persistedIn(state) },
    remoteBindings: false,
  });
  return { db: env.DB, files: env.FILES, close: dispose };
}

/** Where the server puts the content of a file (`server/files/files.ts`). */
export const keyOfFile = (sha256: string): string => `files/${sha256}`;
