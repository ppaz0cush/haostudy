import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { isatty } from 'node:tty';
import { formatSize, plural } from '@/shared/lib/format';
import { Refusal, type Command } from '../command.ts';
import { readDatabase } from '../data/check.ts';
import { userData, type DataFolder } from '../data/folder.ts';
import { whileStopped } from '../data/lock.ts';
import { keyOfFile, openRuntime } from '../data/runtime.ts';
import { openLocal } from '../stored/local.ts';
import type { StoredFile } from '../stored/source.ts';
import { findUnusedFiles, findUsedFiles } from '../stored/unused-files.ts';
import { formatTable } from '../text.ts';

export const cleanFiles: Command = {
  name: 'clean-files',
  summary: 'Deletes files that nothing has used for more than 30 days, after asking',
  help: `Earlier versions of documents, deleted records, the data that was put aside and the copies from before an update all
count as use. Lists the files first and asks. Works only while the app is stopped, and cannot be undone.

  --data <folder>     Where the data is. Otherwise HAOSTUDY_DATA, or ~/.haostudy
  --yes               Do not ask`,
  options: { data: { type: 'string' }, yes: { type: 'boolean' } },
  async run({ option, has }) {
    const folder = userData(option('data'));
    return whileStopped(folder, async () => {
      const files = await findFilesToDelete(folder);
      const size = files.reduce((sum, file) => sum + file.size, 0);
      if (files.length === 0) {
        return { isFine: true, text: 'There are no such files.', data: { files, deleted: false } };
      }
      const isAsked = !has('yes') && isatty(process.stdin.fd);
      const list = `${formatTable(
        ['Checksum', 'Size', 'Stored'],
        files.map((file) => [file.sha256, formatSize(file.size), file.storedAt!.toISOString()]),
      )}\n\n${plural(files.length, 'file')}, ${formatSize(size)}.`;
      const deleted = has('yes') || (isAsked && (await isConfirmed(list)));
      if (deleted) await deleteFiles(folder, files);
      const result = deleted
        ? 'They were deleted.'
        : `Nothing was deleted.${isAsked ? '' : ' With --yes they are.'}`;
      return {
        isFine: true,
        text: isAsked ? result : `${list}\n${result}`,
        data: { files, deleted },
      };
    });
  },
};

async function findFilesToDelete(folder: DataFolder): Promise<StoredFile[]> {
  const copies = existsSync(folder.copies)
    ? readdirSync(folder.copies).filter((name) => name.endsWith('.sqlite'))
    : [];
  const source = await openLocal(folder);
  try {
    const usages = [
      { where: 'the data', ...findUsedFiles(source.db) },
      ...copies.map((name) => ({
        where: `the copy ${name}`,
        ...readDatabase(join(folder.copies, name), findUsedFiles),
      })),
    ];
    const uncertain = usages.find(({ unresolved }) => unresolved.length > 0);
    if (uncertain) {
      throw new Refusal(
        `Nothing was deleted: earlier versions in ${uncertain.where} show files that cannot be identified any more (${uncertain.unresolved.join(', ')}), so any file could be one of them.`,
      );
    }
    const used = new Set(usages.flatMap((usage) => [...usage.used]));
    return findUnusedFiles((await source.listFiles()) ?? [], used);
  } finally {
    await source.close();
  }
}

async function isConfirmed(list: string): Promise<boolean> {
  const terminal = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = await terminal.question(`${list}\nDelete them? This cannot be undone (yes/no) `);
    return answer.trim().toLowerCase() === 'yes';
  } finally {
    terminal.close();
  }
}

async function deleteFiles(folder: DataFolder, files: readonly StoredFile[]): Promise<void> {
  const runtime = await openRuntime(folder.state);
  try {
    for (const { sha256 } of files) {
      // First the row: as long as it is there, the server believes that it has the content and does not store it again.
      await runtime.db.prepare('DELETE FROM files WHERE sha256 = ?').bind(sha256).run();
      await runtime.files.delete(keyOfFile(sha256));
    }
  } finally {
    await runtime.close();
  }
}
