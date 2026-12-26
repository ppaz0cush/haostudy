import { ArchiveRestore } from 'lucide-react';
import { NavLink } from 'react-router';
import { isBackupDue, useComputer, useLastBackup, useSaveStatus } from '@/data';
import { routes } from '@/navigation';
import { formatRelative } from '@/shared/lib/format';
import { Tooltip } from '@/shared/ui/Tooltip';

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
  const icon = (
    <ArchiveRestore size={iconOnly ? 16 : 14} aria-hidden className="shrink-0 text-danger" />
  );
  if (iconOnly) {
    return (
      <Tooltip label={text} side="right">
        <NavLink
          to={routes.settings('data')}
          aria-label={text}
          className="flex size-7 items-center justify-center rounded-md bg-hover"
        >
          {icon}
        </NavLink>
      </Tooltip>
    );
  }
  return (
    <NavLink
      to={routes.settings('data')}
      className="mx-2 mb-1.5 flex min-h-7 items-center gap-2 rounded-md bg-hover px-2 py-1 text-xs text-fg-muted hover:text-fg"
    >
      {icon}
      {text}
    </NavLink>
  );
}
