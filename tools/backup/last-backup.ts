import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Source } from '../stored/source.ts';

const lastBackup = z.object({ at: z.string(), file: z.string() });
export type LastBackup = z.infer<typeof lastBackup>;

const notes = z.record(z.string(), lastBackup);

/** One note for each place that has the same home, such as the data on this computer and a server. */
const fileIn = (home: string): string => join(home, 'last-backup.json');

function readNotes(home: string): z.infer<typeof notes> {
  try {
    return notes.parse(JSON.parse(readFileSync(fileIn(home), 'utf8')));
  } catch {
    return {};
  }
}

/** When everything in a place was in a good backup the last time. `health` warns when that is too long ago. */
export const readLastBackup = (home: string, description: string): LastBackup | null =>
  readNotes(home)[description] ?? null;

export function noteBackup({ home, description }: Source, backup: LastBackup): void {
  if (home === null) return;
  const all = { ...readNotes(home), [description]: backup };
  writeFileSync(fileIn(home), `${JSON.stringify(all, null, 2)}\n`);
}
