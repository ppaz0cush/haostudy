import { ArchiveRestore } from 'lucide-react';
import { NavLink } from 'react-router';
import { useSaveStatus } from '@/data';
import { routes } from '@/navigation';
import { formatRelative } from '@/shared/lib/format';
import { isBackupDue, useLastBackup } from './last-backup';

/** Only appears when work of more than a week exists nowhere else. */
export function BackupReminder() {
  const backup = useLastBackup();
  // The app may stay open for weeks, so every change is a reason to look at the clock again.
  const lastSavedAt = useSaveStatus((state) => state.lastSavedAt);
  if (!isBackupDue(backup, lastSavedAt ?? undefined)) return null;
  return (
    <NavLink
      to={routes.settings('data')}
      className="mx-2 mb-1.5 flex min-h-7 items-center gap-2 rounded-md bg-hover px-2 py-1 text-xs text-fg-muted hover:text-fg"
    >
      <ArchiveRestore size={14} aria-hidden className="shrink-0 text-danger" />
      {backup.at ? `Last backup ${formatRelative(backup.at)}` : 'No backup yet'}
    </NavLink>
  );
}
