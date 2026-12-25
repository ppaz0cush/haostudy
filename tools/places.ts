import { existsSync, openAsBlob, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DATA_PATH, DUMP_PATH, openContents } from './backup/contents.ts';
import { findDamage, readManifest } from './backup/manifest.ts';
import { openComplete, openPresent, openSql, packAgain } from './backup/open-backup.ts';
import { Refusal, tell } from './command.ts';
import { copyDatabase } from './data/copies.ts';
import { dataFolderAt, userData, type DataFolder } from './data/folder.ts';
import { filesOf, openLocal } from './stored/local.ts';
import { sourceFrom, temporaryFolder, type Source } from './stored/source.ts';

/** For the help of every command that reads. */
export const PLACES = `A place is one of these. Without it, the data in HAOSTUDY_DATA or ~/.haostudy is meant.
  <folder>            A data folder, for example .wrangler for the data of development
  <backup>.zip        A backup, or what Settings has downloaded, also when it was unpacked into a folder
  <copy>.sqlite       A copy of the database from before an update. Its files are taken from the data folder
  <export>.sql        The database as SQL, for example from "wrangler d1 export". The same applies to its files`;

interface Choice {
  /** Has the files that belong to a database that comes alone. */
  installation?: DataFolder;
  /** Leaves out the history that a backup has. */
  onlyPresent?: boolean;
  /** Takes what is left of a backup. */
  despiteDamage?: boolean;
}

async function openPlace(place: string | undefined, choice: Choice): Promise<Source> {
  const { installation = userData() } = choice;
  if (place === undefined) return openLocal(installation);
  const path = resolve(place);
  if (!existsSync(path)) throw new Refusal(`${path} does not exist.`);
  if (statSync(path).isDirectory()) {
    return existsSync(join(path, 'state'))
      ? openLocal(dataFolderAt(path))
      : openBackup(path, choice);
  }
  const start = await (await openAsBlob(path)).slice(0, 16).text();
  if (start.startsWith('PK')) return openBackup(path, choice);
  if (start.startsWith('SQLite format 3')) return openCopy(path, installation);
  if (start.trimStart().startsWith('{')) return openDownload(path, await openAsBlob(path));
  if (path.endsWith('.sql')) {
    return openSql(path, readFileSync(path, 'utf8'), filesOf(installation));
  }
  throw new Refusal(`${path} is no data of HaoStudy.\n\n${PLACES}`);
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

async function openCopy(path: string, installation: DataFolder): Promise<Source> {
  const temporary = temporaryFolder();
  const file = join(temporary.path, 'database.sqlite');
  const files = filesOf(installation);
  await copyDatabase(path, file);
  return sourceFrom(path, file, files, async () => {
    await files.close();
    temporary.remove();
  });
}

/** Opens what is stored at a place, and leaves nothing behind. */
export async function withSource<T>(
  place: string | undefined,
  work: (source: Source) => Promise<T>,
  choice: Choice = {},
): Promise<T> {
  const source = await openPlace(place, choice);
  try {
    return await work(source);
  } finally {
    await source.close();
  }
}
