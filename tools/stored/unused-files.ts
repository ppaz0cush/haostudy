import type { DatabaseSync } from 'node:sqlite';
import { withoutMention } from './mentions.ts';
import { readRenderPages } from './render-pages.ts';
import type { StoredFile } from './source.ts';
import { textOfVersion } from './versions.ts';

const DAY = 86_400_000;
/** What the user has deleted can be brought back for this long. */
const KEPT_DAYS = 30;

export const isLongAgo = (moment: Date, now: number): boolean =>
  now - moment.getTime() > KEPT_DAYS * DAY;

export const dayOfDeletion = (unusedSince: Date): string =>
  new Date(unusedSince.getTime() + KEPT_DAYS * DAY).toISOString().slice(0, 10);

export interface FileRecord {
  workspaceId: string;
  id: string;
  name: string;
  size: number;
  sha256: string;
}

/** The same backup may have been restored in several workspaces, and then only one of them may still need the file. */
export const keyOfRecord = ({ workspaceId, id }: Pick<FileRecord, 'workspaceId' | 'id'>): string =>
  `${workspaceId} ${id}`;

/**
 * The files of a workspace that nothing mentions. The app never deletes their records, so they are left when an image
 * is removed from a text, or when a text is deleted for good.
 */
export const findUnusedRecords = (db: DatabaseSync, workspaceId: string): FileRecord[] =>
  withoutMention(
    db,
    workspaceId,
    db
      .prepare(
        `SELECT workspace_id AS workspaceId, id, name, size, sha256 FROM attachments
         WHERE workspace_id = ? ORDER BY id`,
      )
      .all(workspaceId) as unknown as FileRecord[],
  );

export interface Usage {
  /** Checksums of files that something still needs. */
  used: ReadonlySet<string>;
  /** Ids of files that an earlier version shows, but that are in no record: nobody knows which content is meant. */
  unresolved: readonly string[];
}

/**
 * Which files a database needs: those in its records, in the data that was put aside, in deleted records, in earlier
 * versions of documents and drawings, and the pages of Render. The records whose keys are in `without` do not count.
 */
export function findUsedFiles(db: DatabaseSync, without: ReadonlySet<string> = new Set()): Usage {
  const contentOf = new Set<string>();
  const used = new Set(readRenderPages(db).map(({ sha256 }) => sha256));
  const add = (key: string, sha256: string) => {
    contentOf.add(key);
    used.add(sha256);
  };
  const records = db
    .prepare('SELECT workspace_id AS workspaceId, id, sha256 FROM attachments')
    .all() as unknown as FileRecord[];
  for (const record of records) {
    const key = keyOfRecord(record);
    if (!without.has(key)) add(key, record.sha256);
  }
  const changed = db
    .prepare(
      `SELECT workspace_id AS workspaceId, record_id AS id, before FROM changes
       WHERE table_name = 'attachments' AND before IS NOT NULL`,
    )
    .all() as { workspaceId: string; id: string; before: string }[];
  for (const { before, ...record } of changed) {
    add(keyOfRecord(record), (JSON.parse(before) as { sha256: string }).sha256);
  }
  const versions = db
    .prepare(
      `SELECT v.workspace_id AS workspaceId, v.table_name AS kind, v.record, id.value AS id
       FROM content_versions v, json_each(v.refers_to) id WHERE id.value LIKE 'att%'`,
    )
    .iterate() as Iterable<{
    workspaceId: string;
    kind: string;
    record: Uint8Array | string;
    id: string;
  }>;
  const unresolved = new Set<string>();
  for (const { workspaceId, kind, record, id } of versions) {
    if (contentOf.has(keyOfRecord({ workspaceId, id }))) continue;
    if (kind === 'drawings' && pictureOf(record) === id) continue;
    unresolved.add(id);
  }
  return { used, unresolved: [...unresolved] };
}

/**
 * The picture of a drawing is deleted when there is a new one, and the change log forgets it after three months. An
 * earlier version does without: the app draws it from its content.
 */
const pictureOf = (record: Uint8Array | string): string | undefined =>
  (JSON.parse(textOfVersion(record)) as { preview: { attachmentId: string } | null }).preview
    ?.attachmentId;

/** Whoever has just added a file may not have saved the document around it yet. */
export const findUnusedFiles = (
  files: readonly StoredFile[],
  used: ReadonlySet<string>,
  now = Date.now(),
): StoredFile[] =>
  files.filter(
    ({ sha256, storedAt }) => !used.has(sha256) && storedAt !== null && isLongAgo(storedAt, now),
  );
