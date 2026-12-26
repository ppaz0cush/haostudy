import { copyFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { sha256OfFile } from '../checksum.ts';
import { Refusal, tell } from '../command.ts';
import { compare } from '../stored/compare.ts';
import { temporaryFolder, type Source } from '../stored/source.ts';
import { timeStamp } from '../text.ts';
import { removeAtTheEnd } from '../unfinished.ts';
import { openContents } from './contents.ts';
import type { Manifest } from './manifest.ts';
import { openComplete } from './open-backup.ts';
import { attempt, differences, verify, type Verification } from './verify.ts';
import { writeArchive } from './write.ts';

export interface MadeBackup {
  file: string;
  size: number;
  manifest: Manifest;
  verification: Verification;
}

/**
 * Makes a backup and restores it on trial before it gets its name, because a backup that turns out to be useless when it
 * is needed is worse than none.
 */
export async function makeBackup(source: Source, folder: string): Promise<MadeBackup> {
  requireFolder(folder);
  // Not in the final folder, because whoever synchronizes it would take the unfinished file.
  const temporary = temporaryFolder();
  try {
    const draft = join(temporary.path, 'backup.zip');
    tell(`Writing everything in ${source.description} …`);
    const manifest = await writeArchive(source, draft);
    const verification = await verify(draft);
    await attempt(verification, 'Comparing it with the data', async () => {
      const written = await openComplete('the backup', await openContents(draft), manifest);
      try {
        return differences(await compare(source, written, 'everything'));
      } finally {
        await written.close();
      }
    });
    // Better than nothing, but nobody may take it for a good one.
    const suffix = verification.problems.length > 0 ? '-with-problems' : '';
    const file = join(folder, `haostudy-${timeStamp()}${suffix}.zip`);
    await store(draft, file);
    return { file, size: statSync(file).size, manifest, verification };
  } finally {
    temporary.remove();
  }
}

/** Creates only the last folder of a path: a drive that is not there must not be replaced by a folder of its name. */
function requireFolder(folder: string): void {
  if (existsSync(folder)) return;
  if (!existsSync(dirname(folder))) {
    throw new Refusal(`${dirname(folder)} does not exist, so no backup was made.`);
  }
  mkdirSync(folder, { mode: 0o700 });
}

async function store(draft: string, file: string): Promise<void> {
  const unfinished = `${file}.part`;
  const remove = removeAtTheEnd(unfinished);
  try {
    copyFileSync(draft, unfinished);
    if ((await sha256OfFile(unfinished)) !== (await sha256OfFile(draft))) {
      throw new Error(`${dirname(file)} did not keep the backup as it was written.`);
    }
    renameSync(unfinished, file);
  } finally {
    remove();
  }
}
