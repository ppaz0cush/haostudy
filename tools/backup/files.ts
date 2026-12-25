import { openAsBlob, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sha256Of } from '../checksum.ts';
import type { Source } from '../stored/source.ts';

export interface FetchedFiles {
  /** Content by checksum. It stays on the disk until somebody reads it. */
  found: Map<string, Blob>;
  /** Not there, or not what was stored once. */
  missing: string[];
}

/** Puts the content of every file that the database knows into a folder. */
export async function fetchFiles(source: Source, folder: string): Promise<FetchedFiles> {
  const found = new Map<string, Blob>();
  const missing: string[] = [];
  for (const sha256 of knownFiles(source)) {
    const content = await source.readFile(sha256);
    if (!content || sha256Of(content) !== sha256) {
      missing.push(sha256);
      continue;
    }
    const file = join(folder, sha256);
    writeFileSync(file, content);
    found.set(sha256, await openAsBlob(file));
  }
  return { found, missing };
}

export const knownFiles = ({ db }: Source): string[] =>
  db
    .prepare('SELECT sha256 FROM files ORDER BY sha256')
    .all()
    .map(({ sha256 }) => String(sha256));
