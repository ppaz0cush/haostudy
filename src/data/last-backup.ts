import { nowIso, type IsoDateTime } from '@/domain';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';
import { useSaveStatus } from './persistence';

const REMINDER_AFTER = 7 * 24 * 60 * 60_000;

interface LastBackup {
  /** When the data in it was read. */
  at: IsoDateTime | null;
  /** When the first change was saved that is in no backup. */
  changedSince: IsoDateTime | null;
}

/** The same on all computers, see `settings.ts`. It is about the main workspace: Draft neither reminds of a backup, nor changes this. */
export const useLastBackup = createPersistedStore<LastBackup>(
  'last-backup',
  {
    at: z.iso.datetime().nullable().catch(null),
    changedSince: z.iso.datetime().nullable().catch(null),
  },
  { isShared: true },
);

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
