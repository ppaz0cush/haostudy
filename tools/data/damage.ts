import { Refusal } from '../command.ts';

/** What SQLite says about a file that is damaged (11) or no database at all (26). */
export const isDamage = (error: unknown): boolean =>
  [11, 26].includes(((error as { errcode?: number }).errcode ?? 0) & 0xff);

export class DamagedDatabase extends Refusal {
  constructor(file: string, reason: string) {
    super(
      `The database ${file} is damaged: ${reason}. Nothing was changed. docs/maintenance.md explains what to do, in “The database is damaged”.`,
    );
  }
}
