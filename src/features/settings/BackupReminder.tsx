import { ArchiveRestore } from 'lucide-react';
import { isBackupDue, useLastBackup, useSaveStatus } from '@/data';
import { formatRelative } from '@/shared/lib/format';
import { SidebarNote } from './SidebarNote';

/** Only appears when work of more than a week exists nowhere else. */
export function BackupReminder({ iconOnly = false }: { iconOnly?: boolean }) {
  const backup = useLastBackup();
  // The app may stay open for weeks, so every change is a reason to look at the clock again.
  const lastSavedAt = useSaveStatus((state) => state.lastSavedAt);
  if (!isBackupDue(backup, lastSavedAt ?? undefined)) return null;
  const text = backup.at ? `Last backup ${formatRelative(backup.at)}` : 'No backup yet';
  return (
    <SidebarNote icon={ArchiveRestore} text={text} target="data" isTrouble iconOnly={iconOnly} />
  );
}
