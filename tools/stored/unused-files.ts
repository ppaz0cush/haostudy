import type { DatabaseSync } from 'node:sqlite';
import { withoutMention } from './mentions.ts';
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
  id: string;
  name: string;
  size: number;
  sha256: string;
}

/**
 * The files of a workspace that nothing mentions. The app never deletes their records, so they are left when an image
 * is removed from a text, or when a text is deleted for good.
 */
export const findUnusedRecords = (db: DatabaseSync, workspaceId: string): FileRecord[] =>
  withoutMention(
    db,
    workspaceId,
    db
      .prepare('SELECT id, name, size, sha256 FROM attachments WHERE workspace_id = ? ORDER BY id')
      .all(workspaceId) as unknown as FileRecord[],
  );

export interface Usage {
  /** Checksums of files that something still needs. */
  used: ReadonlySet<string>;
  /** Ids of files that an earlier version shows, but that are in no record: nobody knows which content is meant. */
  unresolved: readonly string[];
}

/**
 * Which files a database needs: those in its records, in the data that was put aside, in deleted records and in earlier
 * versions of documents and drawings. The records in `without`, which are in the present data, do not count.
 */
export function findUsedFiles(db: DatabaseSync, without: ReadonlySet<string> = new Set()): Usage {
  const contentOf = new Set<string>();
  const used = new Set<string>();
  const add = (workspace: unknown, id: unknown, sha256: unknown) => {
    contentOf.add(`${workspace as string} ${id as string}`);
    used.add(sha256 as string);
  };
  const records = db
    .prepare(
      `SELECT a.workspace_id, a.id, a.sha256, w.status FROM attachments a
       LEFT JOIN workspaces w ON w.id = a.workspace_id`,
    )
    .all();
  for (const { workspace_id, id, sha256, status } of records) {
    if (status !== 'current' || !without.has(String(id))) add(workspace_id, id, sha256);
  }
  const changed = db
    .prepare(
      `SELECT workspace_id, record_id, before FROM changes
       WHERE table_name = 'attachments' AND before IS NOT NULL`,
    )
    .all();
  for (const { workspace_id, record_id, before } of changed) {
    add(workspace_id, record_id, (JSON.parse(String(before)) as { sha256: string }).sha256);
  }
  const versions = db
    .prepare(
      `SELECT v.workspace_id AS workspace, v.table_name AS kind, v.record, id.value AS id
       FROM content_versions v, json_each(v.refers_to) id WHERE id.value LIKE 'att%'`,
    )
    .iterate() as Iterable<{
    workspace: string;
    kind: string;
    record: Uint8Array | string;
    id: string;
  }>;
  const unresolved = new Set<string>();
  for (const { workspace, kind, record, id } of versions) {
    if (contentOf.has(`${workspace} ${id}`)) continue;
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
