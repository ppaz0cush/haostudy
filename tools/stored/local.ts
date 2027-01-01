import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Refusal } from '../command.ts';
import { DamagedDatabase, isDamage } from '../data/damage.ts';
import { copyDatabase } from '../data/database.ts';
import { databaseIn, type DataFolder } from '../data/folder.ts';
import { keyOfFile, openRuntime, type Runtime } from '../data/runtime.ts';
import { sourceFrom, temporaryFolder, type Files, type Source, type StoredFile } from './source.ts';

/** The data in a folder. It reads a copy, because the app may be running and saving meanwhile. */
export async function openLocal(folder: DataFolder): Promise<Source> {
  const database = databaseIn(folder.state);
  if (!existsSync(database)) {
    throw new Refusal(`There is no data in ${folder.path} yet.`);
  }
  const temporary = temporaryFolder();
  const file = join(temporary.path, 'database.sqlite');
  try {
    await copyDatabase(database, file);
  } catch (error) {
    temporary.remove();
    throw isDamage(error) ? new DamagedDatabase(database, (error as Error).message) : error;
  }
  const files = filesOf(folder);
  return sourceFrom(folder.path, file, files, async () => {
    await files.close();
    temporary.remove();
  });
}

/** The files in a folder. The runtime is only started when somebody asks for one. */
function filesOf({ state }: DataFolder): Files & { close: () => Promise<void> } {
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
