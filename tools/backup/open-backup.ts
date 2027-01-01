import { join } from 'node:path';
import { sha256Of } from '../checksum.ts';
import { Refusal } from '../command.ts';
import { dataFolderAt } from '../data/folder.ts';
import { openLocal } from '../stored/local.ts';
import { sourceFrom, temporaryFolder, type Files, type Source } from '../stored/source.ts';
import { DUMP_PATH, readText, type Contents } from './contents.ts';
import { loadDump } from './dump.ts';
import { importPresent, type Imported } from './import.ts';
import type { Manifest } from './manifest.ts';

/** Everything in a backup, including history. */
export async function openComplete(
  description: string,
  contents: Contents,
  files: Manifest['files'],
): Promise<Source> {
  const sql = await readText(contents, DUMP_PATH);
  if (sql === null) throw new Refusal(`${DUMP_PATH} is missing in ${description}.`);
  return openSql(description, sql, filesIn(contents, files));
}

/** A database that somebody has written as SQL. */
export function openSql(description: string, sql: string, files: Files): Source {
  const temporary = temporaryFolder();
  const file = join(temporary.path, 'database.sqlite');
  try {
    loadDump(sql, file);
  } catch (error) {
    temporary.remove();
    throw new Refusal(`The SQL in ${description} is damaged: ${(error as Error).message}`);
  }
  return sourceFrom(description, file, files, async () => temporary.remove());
}

const isFile = (path: string): boolean => /^([a-z]+\/|other-)files\//.test(path);

/** What the manifest says about them, when that is damaged. */
export async function measureFiles(contents: Contents): Promise<Manifest['files']> {
  const files: Manifest['files'] = [];
  for (const [path, read] of contents) {
    if (!isFile(path)) continue;
    const content = await read()
      .then((blob) => blob.bytes())
      .catch(() => null);
    if (content) files.push({ path, size: content.byteLength, sha256: sha256Of(content) });
  }
  return files;
}

/** The files in a backup by their checksum. */
function filesIn(contents: Contents, files: Manifest['files']): Files {
  const stored = new Map(
    files.filter(({ path }) => isFile(path)).map((file) => [file.sha256, file] as const),
  );
  return {
    async readFile(sha256) {
      const read = contents.get(stored.get(sha256)?.path ?? '');
      try {
        return read ? new Uint8Array(await (await read()).arrayBuffer()) : null;
      } catch {
        return null;
      }
    },
    listFiles: async () =>
      [...stored.values()].map(({ sha256, size }) => ({ sha256, size, storedAt: null })),
  };
}

/** Only the present data: what Settings downloads, or the same part of a complete backup. */
export async function openPresent(
  description: string,
  contents: Contents,
): Promise<Source & Imported> {
  const temporary = temporaryFolder();
  try {
    const folder = dataFolderAt(temporary.path);
    const imported = await importPresent(contents, folder);
    const source = await openLocal(folder);
    return {
      ...source,
      ...imported,
      description,
      contains: 'content',
      async close() {
        await source.close();
        temporary.remove();
      },
    };
  } catch (error) {
    temporary.remove();
    throw error;
  }
}
