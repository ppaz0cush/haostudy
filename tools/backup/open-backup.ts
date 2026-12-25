import { openAsBlob, statSync } from 'node:fs';
import { join } from 'node:path';
import { createZip } from '@/data/zip';
import { Refusal } from '../command.ts';
import { dataFolderAt } from '../data/folder.ts';
import { openLocal } from '../stored/local.ts';
import { sourceFrom, temporaryFolder, type Files, type Source } from '../stored/source.ts';
import { DUMP_PATH, readText, type Contents } from './contents.ts';
import { loadDump } from './dump.ts';
import { importBackup, type Imported } from './import.ts';
import type { Manifest } from './manifest.ts';

/** Everything in a backup, including history. */
export async function openComplete(
  description: string,
  contents: Contents,
  manifest: Manifest,
): Promise<Source> {
  const sql = await readText(contents, DUMP_PATH);
  if (sql === null) throw new Refusal(`${DUMP_PATH} is missing in ${description}.`);
  return openSql(description, sql, filesIn(contents, manifest));
}

/** A database that somebody has written as SQL. */
export function openSql(
  description: string,
  sql: string,
  files: Files & { close?: () => Promise<void> },
): Source {
  const temporary = temporaryFolder();
  const file = join(temporary.path, 'database.sqlite');
  try {
    loadDump(sql, file);
  } catch (error) {
    temporary.remove();
    throw new Refusal(`The SQL in ${description} is damaged: ${(error as Error).message}`);
  }
  return sourceFrom(description, file, files, async () => {
    await files.close?.();
    temporary.remove();
  });
}

/** The files in a backup by their checksum. */
function filesIn(contents: Contents, { files }: Manifest): Files {
  const stored = new Map(
    files
      .filter(({ path }) => /^(other-)?files\//.test(path))
      .map((file) => [file.sha256, file] as const),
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
export async function openPresent(description: string, file: Blob): Promise<Source & Imported> {
  const temporary = temporaryFolder();
  try {
    const folder = dataFolderAt(temporary.path);
    const imported = await importBackup(file, folder);
    const source = await openLocal(folder);
    return {
      ...source,
      ...imported,
      description,
      contains: 'content',
      home: null,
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

/** What the app reads: an unpacked backup has to become one file again. */
export async function packAgain(path: string, contents: Contents): Promise<Blob> {
  if (!statSync(path).isDirectory()) return openAsBlob(path);
  const entries = await Promise.all(
    [...contents].map(async ([name, read]) => ({ path: name, content: await read() })),
  );
  return (await createZip(entries)).file;
}
