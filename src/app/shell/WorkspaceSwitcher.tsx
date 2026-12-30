import { Globe, House, NotebookPen, type LucideIcon } from 'lucide-react';
import type { MouseEvent } from 'react';
import { TAB, type Tab } from '@/shared/config/space';
import { cn } from '@/shared/lib/cn';
import { SHORTCUTS } from '@/shared/shortcuts';
import { Tooltip } from '@/shared/ui/Tooltip';
import { switchWorkspace, useChosenWorkspace, WORKSPACES } from './switch-workspace';

const ORDER = ['main', 'draft', 'render'] as const;
/** Draft looks like the main workspace, and what is in Render is public. So both have a color. */
const TONES = { main: undefined, draft: 'amber', render: 'purple' } as const;
const ICONS: Readonly<Record<Tab, LucideIcon>> = {
  main: House,
  draft: NotebookPen,
  render: Globe,
};

/** The keys lead back to the main workspace from where they have led to. */
function keysTo(tab: Tab): string | undefined {
  const { switchWorkspace: draft, goRender: render } = SHORTCUTS;
  if (tab === 'main') return { main: undefined, draft: draft.keys, render: render.keys }[TAB];
  return tab === 'draft' ? draft.keys : render.keys;
}

/** Links, so that several can be open in tabs of the browser. */
const follow = (event: MouseEvent, tab: Tab) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  if (tab !== TAB) void switchWorkspace(tab);
};

/** Says where the user is, and leads to the other places. */
export function WorkspaceSwitcher() {
  const chosen = useChosenWorkspace(({ space }) => space);
  return (
    <div
      role="group"
      aria-label="Workspace"
      // In a narrow sidebar, the space around the names gives way.
      className="flex max-w-46 min-w-0 flex-1 rounded-md bg-active p-0.5"
    >
      {ORDER.map((tab) => {
        const isCurrent = tab === chosen;
        const { name, path } = WORKSPACES[tab];
        const link = (
          <a
            key={tab}
            href={path}
            aria-current={isCurrent ? 'page' : undefined}
            data-tone={TONES[tab]}
            onClick={(event) => follow(event, tab)}
            className={cn(
              'flex h-6 flex-auto items-center justify-center rounded-sm px-0.5 font-medium text-fg-muted hover:text-fg',
              isCurrent && 'bg-raised text-fg shadow-sm ring-1 ring-line-strong',
              isCurrent &&
                tab !== 'main' &&
                'bg-tone-bg text-tone-fg ring-tone-line hover:text-tone-fg',
            )}
          >
            {name}
          </a>
        );
        return isCurrent ? (
          link
        ) : (
          <Tooltip key={tab} label={`Go to ${name}`} shortcut={keysTo(tab)}>
            {link}
          </Tooltip>
        );
      })}
    </div>
  );
}

/** The same in the narrow sidebar. */
export function WorkspaceSwitcherIcons() {
  return ORDER.map((tab) => {
    const isCurrent = tab === TAB;
    const { name, path } = WORKSPACES[tab];
    const Icon = ICONS[tab];
    const label = isCurrent ? name : `Go to ${name}`;
    return (
      <Tooltip key={tab} label={label} shortcut={isCurrent ? undefined : keysTo(tab)} side="right">
        <a
          href={path}
          aria-label={label}
          aria-current={isCurrent ? 'page' : undefined}
          data-tone={TONES[tab]}
          onClick={(event) => follow(event, tab)}
          className={cn(
            'flex size-7 items-center justify-center rounded-md text-fg-muted hover:bg-hover hover:text-fg',
            isCurrent && 'bg-active text-fg',
            isCurrent && tab !== 'main' && 'bg-tone-bg text-tone-fg hover:text-tone-fg',
          )}
        >
          <Icon size={16} aria-hidden />
        </a>
      </Tooltip>
    );
  });
}
