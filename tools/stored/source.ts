import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SPACES, type Space } from '@/domain';
import { removeAtTheEnd } from '../unfinished.ts';

export interface StoredFile {
  sha256: string;
  size: number;
  storedAt: Date | null;
}

export type Files = Pick<Source, 'readFile' | 'listFiles'> & Partial<Pick<Source, 'hasFiles'>>;

/** Everything that is stored somewhere: in a data folder, on a server or in a backup. */
export interface Source {
  description: string;
  /** Some places have only the present data, without history, kept data and the bookkeeping of the server. */
  contains: 'everything' | 'content';
  /** The workspaces whose data it has. What Settings downloads has only one. */
  spaces: readonly Space[];
  /** A copy of the database that belongs to this command alone, so nothing can change while it reads. */
  file: string;
  db: DatabaseSync;
  /** Whether its files can be read. A database that somebody has exported comes without them. */
  hasFiles: boolean;
  /** The content of a file; null when it is not there. */
  readFile: (sha256: string) => Promise<Uint8Array<ArrayBuffer> | null>;
  /** All content that is there, also what the database does not know; null when nobody can tell. */
  listFiles: () => Promise<StoredFile[] | null>;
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
  { readFile, listFiles, hasFiles = true }: Files,
  close: () => Promise<void>,
): Source {
  const db = new DatabaseSync(file);
  return {
    description,
    contains: 'everything',
    spaces: SPACES,
    file,
    db,
    hasFiles,
    readFile,
    listFiles,
    async close() {
      db.close();
      await close();
    },
  };
}
