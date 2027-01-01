import { openAsBlob, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { SPACES, type Space } from '@/domain';
import { BACKUP_APPS } from '@/data/backup';
import { openZip } from '@/data/zip';
import { Refusal } from '../command.ts';

/** The files of a backup by their paths, whether it is an archive or a folder. */
export type Contents = ReadonlyMap<string, () => Promise<Blob>>;

export const MANIFEST_PATH = 'manifest.json';
export const DUMP_PATH = 'database.sql';
/** In what Settings downloads, and in the folder of each workspace in a complete backup. */
export const DATA_PATH = 'data.json';
export const dataPathOf = (space: Space): string => `${space}/${DATA_PATH}`;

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

const FOLDER_OF_WORKSPACE = new RegExp(`(?<=^|/)(${SPACES.join('|')})/$`);

/** Whoever packs an unpacked backup again usually puts its folder into the archive. */
function withoutFolder(contents: Contents): Contents | null {
  const marker = [MANIFEST_PATH, DUMP_PATH, DATA_PATH]
    .flatMap((name) =>
      [...contents.keys()]
        .filter((path) => `/${path}`.endsWith(`/${name}`))
        // The folder of a workspace belongs to the backup, also when nothing else of it is left.
        .map((path) => path.slice(0, -name.length).replace(FOLDER_OF_WORKSPACE, '')),
    )
    .toSorted((a, b) => a.length - b.length)[0];
  if (marker === undefined) return null;
  return new Map(
    [...contents]
      .filter(([path]) => path.startsWith(marker))
      .map(([path, read]) => [path.slice(marker.length), read]),
  );
}

/** The workspaces whose present data is in it: both, or the one where somebody has downloaded it in Settings. */
export async function spacesIn(contents: Contents): Promise<readonly Space[]> {
  const inFolders = SPACES.filter((space) => contents.has(dataPathOf(space)));
  if (inFolders.length > 0) return inFolders;
  const { app } = parseOrEmpty((await readText(contents, DATA_PATH)) ?? '');
  const space = SPACES.find((one) => BACKUP_APPS[one] === app);
  if (space) return [space];
  throw new Refusal(
    String(app).startsWith('haostudy') ? TOO_OLD : `${DATA_PATH} is no backup of HaoStudy.`,
  );
}

/** Those of which a complete backup has lost the present data. What Settings downloads has only one, and lacks nothing. */
export const lostSpaces = (contents: Contents): readonly Space[] => {
  const lost = SPACES.filter((space) => !contents.has(dataPathOf(space)));
  return contents.has(DATA_PATH) ? [] : lost;
};

export const TOO_OLD =
  'This backup is from before Tech and Life, and cannot be opened any more. Its texts can still be read: unpack it and open index.html, if it has one.';

export function parseOrEmpty(text: string): Readonly<Record<string, unknown>> {
  try {
    return (JSON.parse(text) ?? {}) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export const readText = async (contents: Contents, path: string): Promise<string | null> => {
  const file = await contents.get(path)?.();
  return file ? file.text() : null;
};
