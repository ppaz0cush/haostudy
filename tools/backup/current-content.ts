import type { DatabaseSync } from 'node:sqlite';
import { currentSchemaVersion, type WorkspaceSnapshot } from '@/contract';
import { writeBackup } from '@/data/backup';
import { openZip, type ZipEntry } from '@/data/zip';
import { plural } from '@/shared/lib/format';
import { hasTable } from '../data/migrations.ts';
import { readStored, type WireTables } from '../stored/records.ts';
import { DATA_PATH, readText } from './contents.ts';
import { writePages } from './pages/write-pages.ts';

/** Stays on the list of files in data.json without its content, so that whoever restores it hears its name. */
class LostFile extends Blob {
  override arrayBuffer(): never {
    throw new Error('The content of this file is lost');
  }
}

/**
 * The present data as Settings downloads it, and pages for reading it without the app. The content of files is given by
 * checksum.
 */
export async function writeCurrentContent(
  db: DatabaseSync,
  records: WireTables,
  content: ReadonlyMap<string, Blob>,
  about: string,
): Promise<ZipEntry[]> {
  const { attachments, documents, drawings, ...collections } = Object.fromEntries(
    Object.keys(records).map((table) => [table, readStored(records, table as keyof WireTables)]),
  ) as unknown as WorkspaceSnapshot['collections'] & Omit<WorkspaceSnapshot, 'collections'>;
  const checksums = new Map(records.attachments.map(({ id, sha256 }) => [id, sha256]));
  const snapshot = {
    collections,
    documents,
    drawings,
    attachments: attachments.map((file) => ({
      ...file,
      blob: content.get(checksums.get(file.id) ?? '') ?? new LostFile(),
    })),
    settings: readSettings(db),
  };
  const { file } = await writeBackup(snapshot, currentSchemaVersion());
  const written = await openZip(file);
  const data = JSON.parse((await readText(written, DATA_PATH))!) as {
    attachments: { id: string; path: string }[];
  };
  const paths = new Map(
    data.attachments.filter(({ path }) => written.has(path)).map(({ id, path }) => [id, path]),
  );
  const pages = writePages(
    snapshot,
    paths,
    `${about} ${plural(collections.concepts.length, 'concept')} and ${plural(collections.questions.length, 'question')}. These pages are for reading. Boards, saved views and everything else are in data.json and database.sql.`,
  );
  return [
    ...pages.map(({ path, text }) => ({ path, content: new Blob([text]), compress: true })),
    ...(await Promise.all(
      [...written].map(async ([path, read]) => ({
        path,
        content: await read(),
        compress: path === DATA_PATH,
      })),
    )),
  ];
}

const readSettings = (db: DatabaseSync): Record<string, unknown> =>
  hasTable(db, 'settings')
    ? Object.fromEntries(
        db
          .prepare('SELECT name, value FROM settings ORDER BY name')
          .all()
          .map(({ name, value }) => [String(name), JSON.parse(String(value))]),
      )
    : {};
