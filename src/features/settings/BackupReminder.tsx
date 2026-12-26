import { ArchiveRestore } from 'lucide-react';
import { isBackupDue, useComputer, useLastBackup, useSaveStatus } from '@/data';
import { formatRelative } from '@/shared/lib/format';
import { SidebarNote } from './SidebarNote';

/** Only appears when the backup of today has failed, or when work of more than a week exists nowhere else. */
export function BackupReminder({ iconOnly = false }: { iconOnly?: boolean }) {
  const backup = useLastBackup();
  // The app may stay open for weeks, so every change is a reason to look at the clock again.
  const lastSavedAt = useSaveStatus((state) => state.lastSavedAt);
  const hasFailed = useComputer(({ status }) =>
    Boolean(status?.backup.problem ?? status?.backup.second?.problem),
  );
  if (!hasFailed && !isBackupDue(backup, lastSavedAt ?? undefined)) return null;
  const age = backup.at ? `Last backup ${formatRelative(backup.at)}` : 'No backup yet';
  const text = hasFailed ? 'The backup has failed' : age;
  return (
    <SidebarNote icon={ArchiveRestore} text={text} target="data" isTrouble iconOnly={iconOnly} />
  );
}
