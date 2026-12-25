import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Refusal } from '../command.ts';
import { copyDatabase } from '../data/copies.ts';
import { DamagedDatabase, isDamage } from '../data/damage.ts';
import { databaseIn, type DataFolder } from '../data/folder.ts';
import { keyOfFile, openRuntime, type Runtime } from '../data/runtime.ts';
import { sourceFrom, temporaryFolder, type Files, type Source, type StoredFile } from './source.ts';

/** The data of an installation on this computer. */
export async function openLocal(folder: DataFolder): Promise<Source> {
  const database = databaseIn(folder.state);
  if (!existsSync(database)) {
    throw new Refusal(`There is no data in ${folder.path} yet.`);
  }
  return { ...(await openDatabase(folder.path, database, filesOf(folder))), home: folder.path };
}

/** Reads a copy, because the app may be running and saving meanwhile. */
export async function openDatabase(
  description: string,
  database: string,
  files: Files & { close: () => Promise<void> },
): Promise<Source> {
  const temporary = temporaryFolder();
  const file = join(temporary.path, 'database.sqlite');
  try {
    await copyDatabase(database, file);
  } catch (error) {
    temporary.remove();
    throw isDamage(error) ? new DamagedDatabase(database, (error as Error).message) : error;
  }
  return sourceFrom(description, file, files, async () => {
    await files.close();
    temporary.remove();
  });
}

/** The files of an installation. The runtime is only started when somebody asks for one. */
export function filesOf({ state }: DataFolder): Files & { close: () => Promise<void> } {
  // The runtime would create an installation where there is none.
  if (!existsSync(state)) {
    return { readFile: async () => null, listFiles: async () => null, close: async () => {} };
  }
  let opened: Promise<Runtime> | null = null;
  const runtime = () => (opened ??= openRuntime(state));
  return {
    async readFile(sha256: string) {
      const content = await (await runtime()).files.get(keyOfFile(sha256));
      return content && new Uint8Array(await content.arrayBuffer());
    },
    async listFiles() {
      const { files } = await runtime();
      const found: StoredFile[] = [];
      let cursor: string | undefined;
      do {
        const page = await files.list({ prefix: keyOfFile(''), ...(cursor && { cursor }) });
        found.push(
          ...page.objects.map(({ key, size, uploaded }) => ({
            sha256: key.slice(keyOfFile('').length),
            size,
            storedAt: new Date(uploaded),
          })),
        );
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
      return found;
    },
    close: async () => (await opened)?.close(),
  };
}
