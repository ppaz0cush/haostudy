import { createHash, createHmac } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unstable_readConfig } from 'wrangler';

export const REPOSITORY = fileURLToPath(new URL('../..', import.meta.url));
export const SERVER_CONFIG = join(REPOSITORY, 'wrangler.jsonc');

/** Everything that belongs to the app when it runs on this computer, for development or for showing a version. */
export interface DataFolder {
  path: string;
  /** The database and the files, as Cloudflare's runtime stores them. */
  state: string;
  /** The app as it was built last, unless `start` was told to build it somewhere else. */
  app: string;
}

export function dataFolderAt(path: string): DataFolder {
  const below = (name: string) => join(resolve(path), name);
  return { path: resolve(path), state: below('state'), app: below('app') };
}

export const developmentData = (): DataFolder => dataFolderAt(join(REPOSITORY, '.wrangler'));

/** The folder in which the runtime puts everything. */
export const persistedIn = (state: string): string => join(state, 'v3');

/** The database in the folder of the runtime, which names the file after the id in `wrangler.jsonc`. */
export function databaseIn(state: string): string {
  const [database] = unstable_readConfig({ config: SERVER_CONFIG }).d1_databases;
  const id = database?.preview_database_id ?? database?.database_id ?? '';
  const kind = 'miniflare-D1DatabaseObject';
  const key = createHash('sha256').update(kind).digest();
  const sign = (value: string | Buffer) =>
    createHmac('sha256', key).update(value).digest().subarray(0, 16);
  const name = Buffer.concat([sign(id), sign(sign(id))]).toString('hex');
  return join(persistedIn(state), 'd1', kind, `${name}.sqlite`);
}
