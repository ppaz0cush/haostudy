import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface StoredFile {
  sha256: string;
  size: number;
  storedAt: Date | null;
}

/** Everything that is stored somewhere: in a data folder, on a server or in a backup. */
export interface Source {
  description: string;
  /** A copy of the database that belongs to this command alone, so nothing can change while it reads. */
  file: string;
  db: DatabaseSync;
  /** The content of a file; null when it is not there. */
  readFile: (sha256: string) => Promise<Uint8Array<ArrayBuffer> | null>;
  /** All content that is there, also what the database does not know; null when nobody can tell. */
  listFiles: () => Promise<StoredFile[] | null>;
  close: () => Promise<void>;
}

/** Contains the user's knowledge, so nobody else on this computer can read it, and it has to be removed. */
export function temporaryFolder(): { path: string; remove: () => void } {
  const path = mkdtempSync(join(tmpdir(), 'haostudy-'));
  return { path, remove: () => rmSync(path, { recursive: true, force: true }) };
}

/** Makes a source from a database that was put into a temporary folder. */
export function sourceFrom(
  description: string,
  file: string,
  files: Pick<Source, 'readFile' | 'listFiles'>,
  close: () => Promise<void>,
): Source {
  const db = new DatabaseSync(file);
  return {
    description,
    file,
    db,
    ...files,
    async close() {
      db.close();
      await close();
    },
  };
}
