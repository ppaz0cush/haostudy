import { nowIso, type IsoDateTime, type Space } from '@/domain';
import { SPACE } from '@/shared/config/space';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';
import { useSaveStatus } from './persistence';

const REMINDER_AFTER = 7 * 24 * 60 * 60_000;

interface LastBackup {
  /** When the data in it was read. */
  at: IsoDateTime | null;
  /** When the first change was saved that is in no backup. */
  changedSince: IsoDateTime | null;
}

/** How the settings begin that are about the last backup of any workspace. */
export const ABOUT_BACKUPS = 'backup-of-';
export const aboutBackupOf = (space: Space) => `${ABOUT_BACKUPS}${space}.` as const;
/** And those of this one. */
export const LAST_BACKUP = aboutBackupOf(SPACE);

/** The same on all computers, see `settings.ts`. Each workspace has its own, as it has backups of its own. */
export const useLastBackup = createPersistedStore<LastBackup>('backup', {
  at: z.iso.datetime().nullable().catch(null),
  changedSince: z.iso.datetime().nullable().catch(null),
});

export const isLastBackup = (key: string, value: unknown): boolean =>
  (key === 'at' || key === 'changedSince') &&
  (value === null || (typeof value === 'string' && !Number.isNaN(Date.parse(value))));

/** Another computer may have made a backup without knowing yet that something was changed here before. */
const firstChangeAfter = ({ at, changedSince }: LastBackup): IsoDateTime | null =>
  at !== null && changedSince !== null && changedSince < at ? null : changedSince;

/** Call once when the app starts. */
export const watchForChanges = (): (() => void) =>
  useSaveStatus.subscribe(({ lastSavedAt }, previous) => {
    if (lastSavedAt === previous.lastSavedAt || firstChangeAfter(useLastBackup.getState())) return;
    useLastBackup.setState({ changedSince: nowIso() });
  });

/** Whether so much work is in no backup that the user should know. */
export function isBackupDue(backup: LastBackup, now = Date.now()): boolean {
  const changedSince = firstChangeAfter(backup);
  return changedSince !== null && now - Date.parse(changedSince) > REMINDER_AFTER;
}
