import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { formatSize, plural } from '@/shared/lib/format';
import { isAnyoneThere, isConfirmed } from '../ask.ts';
import { Refusal, type Command } from '../command.ts';
import { readDatabase } from '../data/check.ts';
import { userData, type DataFolder } from '../data/folder.ts';
import { whileStopped } from '../data/while-stopped.ts';
import { keyOfFile, openRuntime } from '../data/runtime.ts';
import { noteUnused } from '../data/unused-since.ts';
import { openLocal } from '../stored/local.ts';
import { readWorkspaces } from '../stored/records.ts';
import type { StoredFile } from '../stored/source.ts';
import {
  dayOfDeletion,
  findUnusedFiles,
  findUnusedRecords,
  findUsedFiles,
  isLongAgo,
  keyOfRecord,
  type FileRecord,
} from '../stored/unused-files.ts';
import { formatTable } from '../text.ts';
import { LOAD_AGAIN } from '../../server/workspaces/delta.ts';
import { isCurrent } from '../../server/workspaces/workspaces.ts';

export const cleanFiles: Command = {
  name: 'clean-files',
  summary: 'Deletes files that nothing has used for more than 30 days, after asking',
  help: `Earlier versions of documents, the trash, the data that was put aside and the copies from before an update all count
as use. The first time, the command only notes which files nothing uses, because nobody else knows since when. If that is
still so 30 days later, it lists them and asks. Works only while the app is stopped, and cannot be undone.

  --data <folder>     Where the data is. Otherwise HAOSTUDY_DATA, or ~/.haostudy
  --yes               Do not ask`,
  options: { data: { type: 'string' }, yes: { type: 'boolean' } },
  async run({ option, has }) {
    const folder = userData(option('data'));
    return whileStopped(folder, async () => {
      const { files, waiting } = await findUnused(folder);
      const later = describeWaiting(waiting);
      if (files.length === 0) {
        return {
          isFine: true,
          text: `There is nothing to delete.${later}`,
          data: { files, waiting, deleted: false },
        };
      }
      const isAsked = !has('yes') && isAnyoneThere();
      const list = `${formatTable(
        ['File', 'Size', 'Stored'],
        files.map(({ name, sha256, size, storedAt }) => [
          name ?? `${sha256.slice(0, 12)}…`,
          formatSize(size),
          storedAt!.toISOString().slice(0, 10),
        ]),
      )}\n\n${plural(files.length, 'file')}, ${formatSize(sizeOf(files))}.`;
      const deleted =
        has('yes') ||
        (isAsked && (await isConfirmed(`${list}\nDelete them? This cannot be undone`)));
      if (deleted) await deleteFiles(folder, files);
      const result = deleted
        ? 'They were deleted.'
        : `Nothing was deleted.${isAsked ? '' : ' With --yes they are.'}`;
      return {
        isFine: true,
        text: `${isAsked ? result : `${list}\n${result}`}${later}`,
        data: { files, waiting, deleted },
      };
    });
  },
};

const sizeOf = (files: readonly { size: number }[]) =>
  files.reduce((sum, file) => sum + file.size, 0);

interface WaitingFile extends FileRecord {
  /** When the command saw for the first time that nothing uses it. */
  unusedSince: Date;
}

interface UnusedFile extends StoredFile {
  /** Null when no record has it any more. */
  name: string | null;
  /** The keys of the records in the present data that have this content. */
  records: string[];
}

const describeWaiting = (waiting: readonly WaitingFile[]): string => {
  if (waiting.length === 0) return '';
  const first = new Date(Math.min(...waiting.map(({ unusedSince }) => unusedSince.getTime())));
  return `\nNot used, but for less than 30 days as far as anybody knows: ${plural(waiting.length, 'file')}, ${formatSize(sizeOf(waiting))}. Run this again after ${dayOfDeletion(first)}.`;
};

async function findUnused(
  folder: DataFolder,
): Promise<{ files: UnusedFile[]; waiting: WaitingFile[] }> {
  const copies = existsSync(folder.copies)
    ? readdirSync(folder.copies).filter((name) => name.endsWith('.sqlite'))
    : [];
  const source = await openLocal(folder);
  try {
    const unused = readWorkspaces(source.db)
      .filter(isCurrent)
      .flatMap(({ id }) => findUnusedRecords(source.db, id));
    const since = noteUnused(folder, unused.map(keyOfRecord));
    const now = Date.now();
    const [old, waiting] = [true, false].map((isOld) =>
      unused
        .map((record) => ({ ...record, unusedSince: since.get(keyOfRecord(record))! }))
        .filter(({ unusedSince }) => isLongAgo(unusedSince, now) === isOld),
    ) as [WaitingFile[], WaitingFile[]];
    const usages = [
      { where: 'the data', ...findUsedFiles(source.db, new Set(old.map(keyOfRecord))) },
      ...copies.map((name) => ({
        where: `the copy ${name}`,
        ...readDatabase(join(folder.copies, name), (db) => findUsedFiles(db)),
      })),
    ];
    const uncertain = usages.find(({ unresolved }) => unresolved.length > 0);
    if (uncertain) {
      throw new Refusal(
        `Nothing was deleted: earlier versions in ${uncertain.where} show files that cannot be identified any more (${uncertain.unresolved.join(', ')}), so any file could be one of them.`,
      );
    }
    const used = new Set(usages.flatMap((usage) => [...usage.used]));
    const files = findUnusedFiles((await source.listFiles()) ?? [], used, now).map((file) => {
      const records = old.filter(({ sha256 }) => sha256 === file.sha256);
      return { ...file, name: records[0]?.name ?? null, records: records.map(keyOfRecord) };
    });
    return { files, waiting };
  } finally {
    await source.close();
  }
}

async function deleteFiles(folder: DataFolder, files: readonly UnusedFile[]): Promise<void> {
  const { db, files: contents, close } = await openRuntime(folder.state);
  try {
    // First the rows: as long as they are there, the server believes that it has the content and does not store it again.
    await db.batch([
      db
        .prepare(
          "DELETE FROM attachments WHERE workspace_id || ' ' || id IN (SELECT value FROM json_each(?1))",
        )
        .bind(JSON.stringify(files.flatMap(({ records }) => records))),
      db
        .prepare('DELETE FROM files WHERE sha256 IN (SELECT value FROM json_each(?1))')
        .bind(JSON.stringify(files.map(({ sha256 }) => sha256))),
      // Open tabs still believe that the files are there. Data that was put aside has not changed, and with a new head
      // it would refuse what a tab has not saved there yet.
      db
        .prepare(`${LOAD_AGAIN} AND status LIKE '%current%'`)
        .bind(`clean-files-${crypto.randomUUID()}`),
    ]);
    for (const { sha256 } of files) await contents.delete(keyOfFile(sha256));
  } finally {
    await close();
  }
}
