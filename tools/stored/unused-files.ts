import type { DatabaseSync } from 'node:sqlite';
import type { StoredFile } from './source.ts';

const DAY = 86_400_000;
/** What the user has deleted can be brought back for this long. */
const KEPT_DAYS = 30;

export interface Usage {
  /** Checksums of files that something still needs. */
  used: ReadonlySet<string>;
  /** Ids of files that an earlier version shows, but that are in no record: nobody knows which content is meant. */
  unresolved: readonly string[];
}

/**
 * Which files a database needs: those in its records, in the data that was put aside, in deleted records and in earlier
 * versions of documents and drawings.
 */
export function findUsedFiles(db: DatabaseSync): Usage {
  const contentOf = new Map<string, Set<string>>();
  const used = new Set<string>();
  const add = (workspace: unknown, id: unknown, sha256: unknown) => {
    const key = `${workspace as string} ${id as string}`;
    contentOf.set(key, (contentOf.get(key) ?? new Set()).add(sha256 as string));
    used.add(sha256 as string);
  };
  for (const row of db.prepare('SELECT workspace_id, id, sha256 FROM attachments').all()) {
    add(row.workspace_id, row.id, row.sha256);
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
  const shown = db
    .prepare(
      `SELECT DISTINCT v.workspace_id AS workspace, id.value AS id
       FROM content_versions v, json_each(v.refers_to) id WHERE id.value LIKE 'att%'`,
    )
    .all() as { workspace: string; id: string }[];
  return {
    used,
    unresolved: shown
      .filter(({ workspace, id }) => !contentOf.has(`${workspace} ${id}`))
      .map(({ id }) => id),
  };
}

/** Whoever has just added a file may not have saved the document around it yet. */
export const findUnusedFiles = (
  files: readonly StoredFile[],
  used: ReadonlySet<string>,
  now = Date.now(),
): StoredFile[] =>
  files.filter(
    ({ sha256, storedAt }) =>
      !used.has(sha256) && storedAt !== null && now - storedAt.getTime() > KEPT_DAYS * DAY,
  );
