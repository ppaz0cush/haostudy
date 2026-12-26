import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { removeAtTheEnd } from '../unfinished.ts';

export interface StoredFile {
  sha256: string;
  size: number;
  storedAt: Date | null;
}

export type Files = Pick<Source, 'readFile' | 'listFiles'>;

/** Everything that is stored somewhere: in a data folder, on a server or in a backup. */
export interface Source {
  description: string;
  /** Some places have only the present data, without history, kept data and the bookkeeping of the server. */
  contains: 'everything' | 'content';
  /**
   * Where the tools put what belongs to it, such as its backups. Null for a copy that nobody works with.
   */
  home: string | null;
  /** A copy of the database that belongs to this command alone, so nothing can change while it reads. */
  file: string;
  db: DatabaseSync;
  /** The content of a file; null when it is not there. */
  readFile: (sha256: string) => Promise<Uint8Array<ArrayBuffer> | null>;
  /** All content that is there, also what the database does not know; null when nobody can tell. */
  listFiles: () => Promise<StoredFile[] | null>;
  /** Tells the app when a backup was made. Null where that is not possible now. */
  tellApp: ((at: string) => Promise<void>) | null;
  close: () => Promise<void>;
}

/** Contains the user's knowledge, so nobody else on this computer can read it, and it has to be removed. */
export function temporaryFolder(): { path: string; remove: () => void } {
  const path = mkdtempSync(join(tmpdir(), 'haostudy-'));
  return { path, remove: removeAtTheEnd(path) };
}

/** Makes a source from a database that was put into a temporary folder. */
export function sourceFrom(
  description: string,
  file: string,
  { readFile, listFiles }: Files,
  close: () => Promise<void>,
): Source {
  const db = new DatabaseSync(file);
  return {
    description,
    contains: 'everything',
    home: null,
    file,
    db,
    readFile,
    listFiles,
    tellApp: null,
    async close() {
      db.close();
      await close();
    },
  };
}
