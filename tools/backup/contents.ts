import { openAsBlob, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { openZip } from '@/data/zip';
import { Refusal } from '../command.ts';

/** The files of a backup by their paths, whether it is an archive or a folder. */
export type Contents = ReadonlyMap<string, () => Promise<Blob>>;

export const MANIFEST_PATH = 'manifest.json';
export const DATA_PATH = 'data.json';
export const DUMP_PATH = 'database.sql';

/** Fails when an archive is not complete. Whether a file in it is damaged turns out when it is read. */
export async function openContents(path: string): Promise<Contents> {
  const contents = withoutFolder(
    statSync(path).isDirectory() ? readFolder(path) : await readArchive(path),
  );
  if (contents) return contents;
  throw new Refusal(
    `${path} contains no backup. When it is a folder with several, name one of the archives in it.`,
  );
}

async function readArchive(path: string): Promise<Contents> {
  try {
    return await openZip(await openAsBlob(path));
  } catch (error) {
    throw new Refusal(`${path} is damaged or incomplete: ${(error as Error).message}`);
  }
}

const readFolder = (path: string): Contents =>
  new Map(
    readdirSync(path, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const file = join(entry.parentPath, entry.name);
        const name = file.slice(path.length + 1).replaceAll(sep, '/');
        return [name, () => openAsBlob(file)];
      }),
  );

/** Whoever packs an unpacked backup again usually puts its folder into the archive. */
function withoutFolder(contents: Contents): Contents | null {
  const marker = [MANIFEST_PATH, DATA_PATH, DUMP_PATH]
    .flatMap((name) =>
      [...contents.keys()]
        .filter((path) => `/${path}`.endsWith(`/${name}`))
        .map((path) => path.slice(0, -name.length)),
    )
    .toSorted((a, b) => a.length - b.length)[0];
  if (marker === undefined) return null;
  return new Map(
    [...contents]
      .filter(([path]) => path.startsWith(marker))
      .map(([path, read]) => [path.slice(marker.length), read]),
  );
}

export const readText = async (contents: Contents, path: string): Promise<string | null> => {
  const file = await contents.get(path)?.();
  return file ? file.text() : null;
};
