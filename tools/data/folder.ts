import { createHash, createHmac } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unstable_readConfig } from 'wrangler';
import { userFolder } from './home.ts';

export const REPOSITORY = fileURLToPath(new URL('../..', import.meta.url));
export const SERVER_CONFIG = join(REPOSITORY, 'wrangler.jsonc');

/** Everything that belongs to one installation of the app on this computer. */
export interface DataFolder {
  path: string;
  /** The database and the files, as Cloudflare's runtime stores them. */
  state: string;
  /** Copies of the database from before an update. */
  copies: string;
  /** What was there before a backup was restored. */
  replaced: string;
  /** What a restore is building. It is only there afterwards when the restore was stopped halfway. */
  restoring: string;
  backups: string;
  /** The app as it was built last, when it is started with `--data`. */
  app: string;
  /** The finished versions that open the user's data (`tools/versions`). */
  versions: string;
  /** What went wrong while the app ran. */
  errors: string;
}

export function dataFolderAt(path: string): DataFolder {
  const below = (name: string) => join(resolve(path), name);
  return {
    path: resolve(path),
    state: below('state'),
    copies: below('copies'),
    replaced: below('replaced'),
    restoring: below('restoring'),
    backups: below('backups'),
    app: below('app'),
    versions: below('versions'),
    errors: below('errors.log'),
  };
}

/** The user's data, outside of the repository, so that nothing that happens there can touch it. */
export const userData = (chosen?: string): DataFolder => dataFolderAt(chosen ?? userFolder());

/** Never the user's data, whatever the environment says. */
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
