import { Menu } from '@base-ui/react/menu';
import { Check, ChevronRight, type LucideIcon } from 'lucide-react';
import { cn } from '../lib/cn';
import { formatShortcut } from '../shortcuts';
import type { MenuEntry } from './menu-types';
import { Dot } from './Tag';

export const MENU_POPUP =
  'bg-raised shadow-popup max-h-[min(var(--available-height),32rem)] min-w-48 max-w-88 overflow-y-auto rounded-lg p-1 outline-none';

const ITEM =
  'flex h-7 items-center gap-2 rounded-md px-2 outline-none select-none data-highlighted:bg-active data-popup-open:bg-active data-disabled:opacity-40';

function Leading({ icon: Icon, danger }: { icon?: LucideIcon; danger?: boolean }) {
  if (!Icon) return null;
  return <Icon size={14} aria-hidden className={cn('shrink-0', danger ? '' : 'text-fg-muted')} />;
}

export function MenuEntries({ entries }: { entries: readonly MenuEntry[] }) {
  return entries.map((entry, index) => {
    const key = 'label' in entry ? `${entry.label}-${index}` : index;
    if (entry.type === 'separator') {
      return <Menu.Separator key={key} className="mx-1 my-1 h-px bg-line" />;
    }
    if (entry.type === 'label') {
      return (
        <div key={key} className="px-2 pt-1.5 pb-1 text-xs font-medium text-fg-faint">
          {entry.label}
        </div>
      );
    }
    if (entry.type === 'submenu') {
      return (
        <Menu.SubmenuRoot key={key}>
          <Menu.SubmenuTrigger className={ITEM}>
            <Leading icon={entry.icon} />
            <span className="flex-1 truncate">{entry.label}</span>
            <ChevronRight size={14} aria-hidden className="-mr-0.5 text-fg-faint" />
          </Menu.SubmenuTrigger>
          <Menu.Portal>
            <Menu.Positioner className="z-50" sideOffset={2} alignOffset={-4}>
              <Menu.Popup data-overlay className={MENU_POPUP}>
                <MenuEntries entries={entry.items} />
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.SubmenuRoot>
      );
    }
    return (
      <Menu.Item
        key={key}
        disabled={entry.disabled}
        onClick={entry.onSelect}
        className={cn(ITEM, entry.danger && 'text-danger')}
      >
        <Leading icon={entry.icon} danger={entry.danger} />
        {entry.tone && <Dot tone={entry.tone} />}
        <span className="flex-1 truncate">{entry.label}</span>
        {entry.hint && <span className="pl-3 text-xs text-fg-faint">{entry.hint}</span>}
        {entry.shortcut && (
          <span className="pl-3 text-xs text-fg-faint">{formatShortcut(entry.shortcut)}</span>
        )}
        {entry.checked !== undefined && (
          <Check
            size={14}
            aria-label={entry.checked ? 'Selected' : undefined}
            className={cn('text-accent', !entry.checked && 'invisible')}
          />
        )}
      </Menu.Item>
    );
  });
}
