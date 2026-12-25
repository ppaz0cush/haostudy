import type { DatabaseSync } from 'node:sqlite';
import { Refusal } from '../command.ts';

/** What SQLite says about a file that is damaged (11) or no database at all (26). */
export const isDamage = (error: unknown): boolean =>
  [11, 26].includes(((error as { errcode?: number }).errcode ?? 0) & 0xff);

export class DamagedDatabase extends Refusal {
  constructor(which: string, reason: string) {
    super(
      `The database ${which} is damaged: ${reason}. Nothing was changed. docs/maintenance.md explains what to do, in “The database is damaged”.`,
    );
  }
}

/** What is damaged according to SQLite. When it is much, already the search for it fails. */
export function findDamageIn(db: DatabaseSync, check: 'quick_check' | 'integrity_check'): string[] {
  try {
    const found = db.prepare(`PRAGMA ${check}`).all();
    return found.map((row) => String(row[check])).filter((text) => text !== 'ok');
  } catch (error) {
    if (!isDamage(error)) throw error;
    return [(error as Error).message];
  }
}
