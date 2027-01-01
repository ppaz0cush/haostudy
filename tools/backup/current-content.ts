import type { DatabaseSync } from 'node:sqlite';
import { currentSchemaVersion, type Settings, type WorkspaceSnapshot } from '@/contract';
import { entriesOfBackup, pathInBackup } from '@/data/backup';
import type { ZipEntry } from '@/data/zip';
import type { Space } from '@/domain';
import { plural } from '@/shared/lib/format';
import { readStored, type WireTables } from '../stored/records.ts';
import { writePages } from './pages/write-pages.ts';

/**
 * The present data of a workspace as Settings downloads it there, and pages for reading it without the app. The content of files
 * is given by checksum.
 */
export function writeCurrentContent(
  db: DatabaseSync,
  space: Space,
  records: WireTables,
  content: ReadonlyMap<string, Blob>,
): ZipEntry[] {
  const { attachments, documents, drawings, ...collections } = Object.fromEntries(
    Object.keys(records).map((table) => [table, readStored(records, table as keyof WireTables)]),
  ) as unknown as WorkspaceSnapshot['collections'] & Omit<WorkspaceSnapshot, 'collections'>;
  const checksums = new Map(records.attachments.map(({ id, sha256 }) => [id, sha256]));
  const contentOf = (id: string) => content.get(checksums.get(id) ?? '');
  const snapshot = {
    collections,
    documents,
    drawings,
    // One whose content is lost stays on the list, so that whoever restores it hears its name.
    attachments: attachments.map((file) => ({ ...file, blob: contentOf(file.id) ?? new Blob() })),
    settings: readSettings(db),
  };
  const lost = new Set(attachments.filter(({ id }) => !contentOf(id)).map(pathInBackup));
  const paths = new Map(
    attachments.filter(({ id }) => contentOf(id)).map((file) => [file.id, pathInBackup(file)]),
  );
  const pages = writePages(
    snapshot,
    paths,
    `${plural(collections.concepts.length, 'concept')}. These pages are for reading. Everything else is in data.json and database.sql.`,
  );
  return [
    ...pages.map(({ path, text }) => ({ path, content: new Blob([text]), compress: true })),
    ...entriesOfBackup(snapshot, currentSchemaVersion(), space).filter(
      ({ path }) => !lost.has(path),
    ),
  ].map((entry) => ({ ...entry, path: `${space}/${entry.path}` }));
}

const readSettings = (db: DatabaseSync): Settings =>
  Object.fromEntries(
    db
      .prepare('SELECT name, value FROM settings ORDER BY name')
      .all()
      .map(({ name, value }) => [String(name), JSON.parse(String(value))]),
  ) as Settings;
