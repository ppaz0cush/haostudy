import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { sha256OfFile } from '../checksum.ts';
import { Refusal } from '../command.ts';
import { removeAtTheEnd } from '../unfinished.ts';
import { findReplaced } from './tidy.ts';

/** Creates only the last folder of a path: a drive that is not there must not be replaced by a folder of its name. */
export function requireFolder(folder: string): void {
  if (existsSync(folder)) return;
  if (!existsSync(dirname(folder))) {
    throw new Refusal(`${dirname(folder)} does not exist, so no backup was made.`);
  }
  mkdirSync(folder, { mode: 0o700 });
}

/** Copies a finished backup. It gets its name only when all of it has arrived. */
export async function storeBackup(source: string, file: string): Promise<void> {
  const unfinished = `${file}.part`;
  const remove = removeAtTheEnd(unfinished);
  try {
    await copyFile(source, unfinished);
    if ((await sha256OfFile(unfinished)) !== (await sha256OfFile(source))) {
      throw new Error(`${dirname(file)} did not keep the backup as it was written.`);
    }
    renameSync(unfinished, file);
  } finally {
    remove();
  }
}

/** Deletes the backups that newer ones have replaced, and says which. */
export function tidy(folder: string): string[] {
  const replaced = findReplaced(readdirSync(folder));
  for (const name of replaced) rmSync(join(folder, name));
  return replaced;
}
