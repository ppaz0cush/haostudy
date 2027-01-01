import { isDeepStrictEqual } from 'node:util';
import { tell } from '../command.ts';
import { readDatabase } from '../data/database.ts';
import { databaseIn, dataFolderAt, type DataFolder } from '../data/folder.ts';
import { applyMigrations, readMigrations } from '../data/migrations.ts';
import { compare, type Comparison } from '../stored/compare.ts';
import { describeComparison } from '../stored/describe.ts';
import { checkIntegrity, type Finding } from '../stored/integrity.ts';
import { openLocal } from '../stored/local.ts';
import { temporaryFolder, type Source } from '../stored/source.ts';
import { countAll } from '../stored/tables.ts';
import {
  DATA_PATH,
  dataPathOf,
  DUMP_PATH,
  lostSpaces,
  openContents,
  spacesIn,
  type Contents,
} from './contents.ts';
import { checkFiles, readManifest, type Manifest } from './manifest.ts';
import { openComplete, openPresent } from './open-backup.ts';
import { build } from './restore.ts';
import type { Imported } from './import.ts';

export interface Verification {
  /** Null for what Settings has downloaded, which has none. */
  manifest: Manifest | null;
  /** What was tried and proves that the backup is good. */
  passed: string[];
  /** What is wrong with the backup itself. */
  problems: string[];
  /** Only worth knowing. */
  notes: string[];
  /** What is wrong with the data in it, and was so before. The backup can be perfect nevertheless. */
  findings: Finding[];
}

/** Restores a backup on trial, from everything that it can be restored from. */
export async function verify(path: string): Promise<Verification> {
  const contents = await openContents(path);
  const manifest = await readManifest(contents);
  // Says what is wrong with something else before anything is tried.
  if (!manifest) await spacesIn(contents);
  const result: Verification = { manifest, passed: [], problems: [], notes: [], findings: [] };
  const temporary = temporaryFolder();
  try {
    const backup = { path, contents, folder: dataFolderAt(temporary.path) };
    await (manifest
      ? checkComplete({ ...backup, manifest }, result)
      : checkPresent(backup, result));
  } finally {
    temporary.remove();
  }
  return result;
}

interface Backup {
  path: string;
  contents: Contents;
  /** Where it is restored on trial. */
  folder: DataFolder;
}

/** Notes what comes out of one step. A failure must not hide what the others find. */
export async function attempt(
  { passed, problems }: Verification,
  title: string,
  work: () => Promise<string[]>,
): Promise<boolean> {
  tell(`${title} …`);
  const found = await work().catch((error: Error) => [error.message]);
  if (found.length === 0) passed.push(title);
  problems.push(...found.map((problem) => `${title}: ${problem}`));
  return found.length === 0;
}

const checkPresent = ({ path, contents }: Backup, result: Verification): Promise<boolean> =>
  attempt(result, `Restoring ${DATA_PATH}`, () =>
    withPresent(path, contents, async (present) => {
      result.notes.push(...present.repairs);
      result.findings = await checkIntegrity(present);
      return [
        ...lostSpaces(contents).map((space) => `${dataPathOf(space)} is missing`),
        ...present.missingFiles.map((name) => `the file “${name}” is missing`),
      ];
    }),
  );

async function checkComplete(
  backup: Backup & { manifest: Manifest },
  result: Verification,
): Promise<void> {
  const { path, contents, folder, manifest } = backup;
  await attempt(result, 'Checking every file and its checksum', async () => {
    const { problems, unknown } = await checkFiles(contents, manifest);
    result.notes.push(...unknown.map((name) => `${name} is not part of the backup`));
    return problems;
  });
  if (!(await attempt(result, `Restoring ${DUMP_PATH}`, () => restoreDump(backup)))) {
    // There is nothing to compare it with.
    await checkPresent(backup, result);
    return;
  }
  await attempt(result, 'Updating it to this version of the app', () => update(folder));
  const restored = await openLocal(folder);
  try {
    result.findings = await checkIntegrity(restored);
    // The app does not restore a file from data.json without its content.
    const forget = restored.db.prepare('DELETE FROM attachments WHERE sha256 = ?');
    for (const { sha256 } of manifest.missingFiles) forget.run(sha256);
    await attempt(result, `Restoring ${DATA_PATH} and comparing both`, () =>
      withPresent(path, contents, async (present) =>
        differences(await compare(restored, present, 'content')),
      ),
    );
  } finally {
    await restored.close();
  }
}

async function restoreDump({
  path,
  contents,
  manifest,
  folder,
}: Backup & { manifest: Manifest }): Promise<string[]> {
  const source = await openComplete(path, contents, manifest.files);
  try {
    const { missingFiles, comparison } = await build(source, folder);
    const known = manifest.missingFiles.map(({ sha256 }) => sha256);
    return [
      ...(isDeepStrictEqual(countAll(source.db), manifest.counts)
        ? []
        : ['it does not have as many rows as when the backup was made']),
      ...missingFiles
        .filter((sha256) => !known.includes(sha256))
        .map((sha256) => `the file ${sha256} is missing or damaged`),
      ...differences(comparison),
    ];
  } finally {
    await source.close();
  }
}

/** Such a backup may be complete, but only that version can tell. */
export const NEWER = 'it was made by a newer version';

/** A backup may be older than the app that it is needed for. */
async function update(folder: DataFolder): Promise<string[]> {
  const { waiting, unknown } = readDatabase(databaseIn(folder.state), readMigrations);
  if (unknown.length > 0) return [`${NEWER} (${unknown.join(', ')})`];
  if (waiting.length > 0) await applyMigrations(folder.state);
  return [];
}

async function withPresent(
  path: string,
  contents: Contents,
  work: (present: Source & Imported) => Promise<string[]>,
): Promise<string[]> {
  const present = await openPresent(path, contents);
  try {
    return await work(present);
  } finally {
    await present.close();
  }
}

export const differences = (comparison: Comparison): string[] =>
  comparison.isSame
    ? []
    : [`not everything comes back the same.\n${describeComparison(comparison)}`];
