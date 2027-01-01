import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { plural } from '@/shared/lib/format';
import { sha256Of } from '../checksum.ts';
import { Refusal } from '../command.ts';
import { copyDatabase } from '../data/database.ts';
import { databaseIn, dataFolderAt, type DataFolder } from '../data/folder.ts';
import { keyOfFile, openRuntime } from '../data/runtime.ts';
import { compare, type Comparison } from '../stored/compare.ts';
import { openLocal } from '../stored/local.ts';
import type { Source } from '../stored/source.ts';
import { removeAtTheEnd } from '../unfinished.ts';
import { knownFiles } from './files.ts';

interface Built {
  missingFiles: string[];
  comparison: Comparison;
}

/** Puts everything into an empty folder, reads all of it back, and compares it with the source. */
export async function build(source: Source, folder: DataFolder): Promise<Built> {
  await copyDatabase(source.file, databaseIn(folder.state));
  const missingFiles: string[] = [];
  const runtime = await openRuntime(folder.state);
  try {
    for (const sha256 of knownFiles(source)) {
      const content = await source.readFile(sha256);
      if (content && sha256Of(content) === sha256) {
        await runtime.files.put(keyOfFile(sha256), content, { sha256 });
      } else missingFiles.push(sha256);
    }
  } finally {
    await runtime.close();
  }
  const built = await openLocal(folder);
  try {
    return { missingFiles, comparison: await compare(source, built, 'everything') };
  } finally {
    await built.close();
  }
}

/** Only for a folder without data, so that nothing can be replaced. The data is there when all of it is, and was compared. */
export async function restore(
  source: Source,
  folder: DataFolder,
  acceptsMissingFiles = false,
): Promise<Built> {
  if (existsSync(folder.state)) {
    throw new Refusal(
      `There is data in ${folder.path} already. Nothing was changed. Name a new folder.`,
    );
  }
  mkdirSync(folder.path, { recursive: true, mode: 0o700 });
  const next = dataFolderAt(join(folder.path, 'restoring'));
  const remove = removeAtTheEnd(next.path);
  try {
    const built = await build(source, next);
    const { missingFiles, comparison } = built;
    if (missingFiles.length > 0 && !acceptsMissingFiles) {
      throw new Refusal(
        `Nothing was restored, because ${plural(missingFiles.length, 'file')} in ${source.description} ${missingFiles.length === 1 ? 'is' : 'are'} missing or damaged. Look for a better backup, or use --despite-damage to restore everything else.`,
      );
    }
    if (!comparison.isSame) {
      throw new Error(
        `Nothing was restored, because it would not be the same: ${JSON.stringify(comparison)}`,
      );
    }
    renameSync(next.state, folder.state);
    return built;
  } finally {
    remove();
  }
}
