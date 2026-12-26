import { existsSync, openAsBlob, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DATA_PATH, DUMP_PATH, openContents } from './backup/contents.ts';
import { findDamage, readManifest } from './backup/manifest.ts';
import { openComplete, openPresent, openSql, packAgain } from './backup/open-backup.ts';
import { Refusal, tell } from './command.ts';
import { findDamageIn } from './data/damage.ts';
import { dataFolderAt, persistedIn, userData, type DataFolder } from './data/folder.ts';
import { hasTable, updateCopy } from './data/migrations.ts';
import { filesOf, openDatabase, openLocal } from './stored/local.ts';
import { isAddress, openRemote } from './stored/remote.ts';
import type { Source } from './stored/source.ts';

/** For the help of every command that reads. */
export const PLACES = `A place is one of these. Without it, the data in HAOSTUDY_DATA or ~/.haostudy is meant.
  <folder>            A data folder, for example .wrangler for the data of development
  <backup>.zip        A backup, or what Settings has downloaded, also when it was unpacked into a folder
  <copy>.sqlite       A copy of the database from before an update. Its files are taken from the data folder
  <export>.sql        The database as SQL. The same applies to its files
  https://<address>   The published app. It needs a key from its settings, in the variable HAOSTUDY_KEY`;

interface Choice {
  /** Has the files that belong to a database that comes alone. */
  installation?: DataFolder;
  /** Leaves out the history that a backup has. */
  onlyPresent?: boolean;
  /** Takes what is left of a backup. */
  despiteDamage?: boolean;
  /** Also reads what an earlier version of the app has written, in the form of this one. */
  asPresent?: boolean;
}

async function openPlace(place: string | undefined, choice: Choice): Promise<Source> {
  const { installation = userData(), onlyPresent } = choice;
  if (place === undefined) return openLocal(installation);
  const path = isAddress(place) ? null : resolve(place);
  if (path && !existsSync(path)) throw new Refusal(`${path} does not exist.`);
  const isFolder = path !== null && statSync(path).isDirectory();
  const start = path && !isFolder ? await (await openAsBlob(path)).slice(0, 16).text() : '';
  if (path && (isFolder ? !existsSync(join(path, 'state')) : start.startsWith('PK'))) {
    return openBackup(path, choice);
  }
  if (onlyPresent) throw new Refusal(`Only a backup can be used without its history: ${place}`);
  if (!path) return openRemote(place);
  if (isFolder) return openLocal(dataFolderAt(path));
  if (start.startsWith('SQLite format 3')) {
    return requireTables(
      await openDatabase(path, path, filesOf(folderAround(path) ?? installation)),
    );
  }
  if (start.trimStart().startsWith('{')) return openDownload(path, await openAsBlob(path));
  if (path.endsWith('.sql')) return requireTables(openExport(path, installation));
  throw new Refusal(`${path} is no data of HaoStudy.\n\n${PLACES}`);
}

/** The data folder in which the runtime keeps this database, for example one that a restore has moved to “replaced”. */
function folderAround(file: string): DataFolder | null {
  const folder = dataFolderAt(join(file, '../../../../..'));
  return file.startsWith(join(persistedIn(folder.state), 'd1')) ? folder : null;
}

async function requireTables(source: Source): Promise<Source> {
  if (hasTable(source.db, 'workspaces')) return source;
  await source.close();
  throw new Refusal(`${source.description} contains no data of HaoStudy.`);
}

async function openBackup(
  path: string,
  { onlyPresent = false, despiteDamage = false }: Choice,
): Promise<Source> {
  const contents = await openContents(path);
  const manifest = await readManifest(contents).catch((error: Error) => {
    if (despiteDamage) return null;
    throw error;
  });
  const used = onlyPresent ? DATA_PATH : DUMP_PATH;
  const file = manifest?.files.find((it) => it.path === used);
  const damage = file && !despiteDamage && (await findDamage(contents, file));
  if (damage) {
    throw new Refusal(`${path} is damaged: ${damage}. docs/backup.md says what can still be done.`);
  }
  return manifest && !onlyPresent
    ? openComplete(path, contents, manifest)
    : openDownload(path, await packAgain(path, contents));
}

/** Says what is not as it was. Nobody would expect it otherwise. */
async function openDownload(path: string, file: Blob): Promise<Source> {
  const source = await openPresent(path, file);
  const remarks = [
    ...source.missingFiles.map((name) => `The file “${name}” is missing in it.`),
    ...source.repairs,
  ];
  if (remarks.length > 0) tell(`${path}:\n${remarks.map((it) => `  ${it}`).join('\n')}\n`);
  return source;
}

function openExport(path: string, installation: DataFolder): Source {
  const sql = readFileSync(path, 'utf8');
  // What the release tools store begins in the same way, but is exact (tools/release/importable.ts).
  if (/^PRAGMA defer_foreign_keys=TRUE;\s*CREATE TABLE (?!restore_parts )/.test(sql)) {
    tell(
      `${path} comes from “wrangler d1 export”, which does not keep every text: the two characters \\n, which are common in code, become a line break. Use a backup if there is one.\n`,
    );
  }
  return openSql(path, sql, filesOf(installation));
}

/** Opens what is stored at a place, and leaves nothing behind. */
export async function withSource<T>(
  place: string | undefined,
  work: (source: Source) => Promise<T>,
  choice: Choice = {},
): Promise<T> {
  const source = await openPlace(place, choice);
  try {
    if (choice.asPresent && findDamageIn(source.db, 'quick_check').length === 0) {
      updateCopy(source.db);
    }
    return await work(source);
  } finally {
    await source.close();
  }
}
