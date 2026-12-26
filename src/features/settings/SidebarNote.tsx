import type { LucideIcon } from 'lucide-react';
import { NavLink } from 'react-router';
import { routes, type SettingsSection } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { Tooltip } from '@/shared/ui/Tooltip';

interface SidebarNoteProps {
  icon: LucideIcon;
  text: string;
  /** Where the settings say more about it, or what a click does. */
  target: SettingsSection | (() => void);
  isTrouble?: boolean;
  iconOnly: boolean;
}

/** One line at the bottom of the sidebar that needs no answer now, or only its icon while that is collapsed. */
export function SidebarNote({ icon: Icon, text, target, isTrouble, iconOnly }: SidebarNoteProps) {
  const props = {
    className: iconOnly
      ? 'flex size-7 items-center justify-center rounded-md bg-hover'
      : 'mx-2 mb-1.5 flex min-h-7 items-center gap-2 rounded-md bg-hover px-2 py-1 text-left text-xs text-fg-muted hover:text-fg',
    children: (
      <>
        <Icon
          size={iconOnly ? 16 : 14}
          aria-hidden
          className={cn('shrink-0', isTrouble ? 'text-danger' : 'text-accent')}
        />
        <span className={iconOnly ? 'sr-only' : undefined}>{text}</span>
      </>
    ),
  };
  const note =
    typeof target === 'string' ? (
      <NavLink to={routes.settings(target)} {...props} />
    ) : (
      <button type="button" onClick={target} {...props} />
    );
  if (!iconOnly) return note;
  return (
    <Tooltip label={text} side="right">
      {note}
    </Tooltip>
  );
}
