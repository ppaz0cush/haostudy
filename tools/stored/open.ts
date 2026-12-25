import { existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Refusal } from '../command.ts';
import { dataFolderAt, userData } from '../data/folder.ts';
import { openLocal } from './local.ts';
import type { Source } from './source.ts';

/** For the help of every command that reads. */
export const PLACES = `A place is one of these. Without it, the data in HAOSTUDY_DATA or ~/.haostudy is meant.
  <folder>            A data folder, for example .wrangler for the data of development`;

async function openSource(place: string | undefined): Promise<Source> {
  if (place === undefined) return openLocal(userData());
  const path = resolve(place);
  if (!existsSync(path)) throw new Refusal(`${path} does not exist.`);
  if (statSync(path).isDirectory() && existsSync(join(path, 'state'))) {
    return openLocal(dataFolderAt(path));
  }
  throw new Refusal(`${path} is no data of HaoStudy.\n\n${PLACES}`);
}

/** Opens what is stored at a place, and leaves nothing behind. */
export async function withSource<T>(
  place: string | undefined,
  work: (source: Source) => Promise<T>,
): Promise<T> {
  const source = await openSource(place);
  try {
    return await work(source);
  } finally {
    await source.close();
  }
}
