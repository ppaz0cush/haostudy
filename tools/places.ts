import { existsSync, openAsBlob, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  dataPathOf,
  DUMP_PATH,
  lostSpaces,
  openContents,
  type Contents,
} from './backup/contents.ts';
import { findDamage, readManifest } from './backup/manifest.ts';
import { measureFiles, openComplete, openPresent, openSql } from './backup/open-backup.ts';
import { SPACES } from '@/domain';
import { Refusal, tell } from './command.ts';
import { findDamageIn } from './data/damage.ts';
import { dataFolderAt } from './data/folder.ts';
import { hasTable, updateCopy } from './data/migrations.ts';
import { openLocal } from './stored/local.ts';
import { isAddress, openRemote } from './stored/remote.ts';
import type { Source } from './stored/source.ts';

/** For the help of every command that reads. */
export const PLACES = `A place is one of these:
  https://<address>   The website. It needs a key from its settings, in the variable HAOSTUDY_KEY
  <backup>.zip        A backup, or what Settings has downloaded, also when it was unpacked into a folder
  <folder>            The data of an app on this computer, for example .wrangler for that of development
  <export>.sql        The database alone, such as the copy that every release makes. Its files are not looked at`;

interface Choice {
  /** Leaves out the history that a backup has. */
  onlyPresent?: boolean;
  /** Takes what is left of a backup. */
  despiteDamage?: boolean;
  /** Also reads what an earlier version of the app has written, in the form of this one. */
  asPresent?: boolean;
}

async function openPlace(place: string, choice: Choice): Promise<Source> {
  const path = isAddress(place) ? null : resolve(place);
  if (path && !existsSync(path)) throw new Refusal(`${path} does not exist.`);
  const isFolder = path !== null && statSync(path).isDirectory();
  const start = path && !isFolder ? await (await openAsBlob(path)).slice(0, 16).text() : '';
  if (path && (isFolder ? !existsSync(join(path, 'state')) : start.startsWith('PK'))) {
    return openBackup(path, choice);
  }
  if (choice.onlyPresent) {
    throw new Refusal(`Only a backup can be used without its history: ${place}`);
  }
  if (!path) return openRemote(place);
  if (isFolder) return openLocal(dataFolderAt(path));
  if (path.endsWith('.sql')) return openExport(path);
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
  const requireGood = (damage: string | null | undefined) => {
    if (!damage || despiteDamage) return;
    throw new Refusal(`${path} is damaged: ${damage}. docs/backup.md says what can still be done.`);
  };
  const used = onlyPresent ? SPACES.map(dataPathOf) : [DUMP_PATH];
  for (const file of manifest?.files.filter((it) => used.includes(it.path)) ?? []) {
    requireGood(await findDamage(contents, file));
  }
  if (contents.has(DUMP_PATH) && !onlyPresent) {
    return openComplete(path, contents, manifest?.files ?? (await measureFiles(contents)));
  }
  const [lost] = lostSpaces(contents);
  requireGood(lost && `${dataPathOf(lost)} is missing`);
  return openDownload(path, contents);
}

/** Says what is not as it was. Nobody would expect it otherwise. */
async function openDownload(path: string, contents: Contents): Promise<Source> {
  const source = await openPresent(path, contents);
  const remarks = [
    ...lostSpaces(contents).map((space) => `Everything in ${space} is missing in it.`),
    ...source.missingFiles.map((name) => `The file “${name}” is missing in it.`),
    ...source.repairs,
  ];
  if (remarks.length > 0) tell(`${path}:\n${remarks.map((it) => `  ${it}`).join('\n')}\n`);
  return source;
}

async function openExport(path: string): Promise<Source> {
  const sql = readFileSync(path, 'utf8');
  // What the release tools store begins in the same way, but is exact (tools/release/importable.ts).
  if (/^PRAGMA defer_foreign_keys=TRUE;\s*CREATE TABLE (?!restore_parts )/.test(sql)) {
    tell(
      `${path} comes from “wrangler d1 export”, which does not keep every text: the two characters \\n, which are common in code, become a line break. Use a backup if there is one.\n`,
    );
  }
  const source = openSql(path, sql, {
    hasFiles: false,
    readFile: async () => null,
    listFiles: async () => null,
  });
  if (hasTable(source.db, 'workspaces')) return source;
  await source.close();
  throw new Refusal(`${path} contains no data of HaoStudy.`);
}

/** Opens what is stored at a place, and leaves nothing behind. */
export async function withSource<T>(
  place: string | undefined,
  work: (source: Source) => Promise<T>,
  choice: Choice = {},
): Promise<T> {
  if (place === undefined) {
    throw new Refusal(`Say which data is meant: --from <place>\n\n${PLACES}`);
  }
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
