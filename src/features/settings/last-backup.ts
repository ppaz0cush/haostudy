import { useSaveStatus } from '@/data';
import { nowIso, type IsoDateTime } from '@/domain';
import { createPersistedStore } from '@/shared/lib/persisted-store';

const REMINDER_AFTER = 7 * 24 * 60 * 60_000;

interface LastBackup {
  /** When the data in it was read. */
  at: IsoDateTime | null;
  /** When the first change was saved that is in no backup. */
  changedSince: IsoDateTime | null;
}

export const useLastBackup = createPersistedStore<LastBackup>(
  'last-backup',
  { at: null, changedSince: null },
  { syncTabs: true },
);

/** Call once when the app starts. */
export const watchForChanges = (): (() => void) =>
  useSaveStatus.subscribe(({ lastSavedAt }, previous) => {
    if (lastSavedAt === previous.lastSavedAt || useLastBackup.getState().changedSince) return;
    useLastBackup.setState({ changedSince: nowIso() });
  });

/** Whether so much work is in no backup that the user should know. */
export const isBackupDue = ({ changedSince }: LastBackup, now = Date.now()): boolean =>
  changedSince !== null && now - Date.parse(changedSince) > REMINDER_AFTER;
