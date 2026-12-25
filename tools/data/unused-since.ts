import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { DataFolder } from './folder.ts';

const dates = z.record(z.string(), z.iso.datetime());

/**
 * Notes since when nothing uses some files, and returns it. The database cannot tell: it only knows what is used now.
 * The note is kept next to the database, so that it goes away together with it when a backup is restored.
 */
export function noteUnused(
  { state }: DataFolder,
  ids: readonly string[],
  now = new Date(),
): Map<string, Date> {
  const file = join(state, 'unused-since.json');
  const known = read(file);
  const since = Object.fromEntries(ids.map((id) => [id, known[id] ?? now.toISOString()]));
  writeFileSync(file, `${JSON.stringify(since, null, 2)}\n`);
  return new Map(Object.entries(since).map(([id, date]) => [id, new Date(date)]));
}

/** Without a readable note, the time begins again. */
function read(file: string): Record<string, string> {
  try {
    return dates.parse(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return {};
  }
}
