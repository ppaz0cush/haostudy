import { BookText, House, NotebookPen, type LucideIcon } from 'lucide-react';
import type { MouseEvent } from 'react';
import { SPACE, type AppSpace } from '@/shared/config/space';
import { cn } from '@/shared/lib/cn';
import { SHORTCUTS } from '@/shared/shortcuts';
import { Tooltip } from '@/shared/ui/Tooltip';
import { switchWorkspace, useChosenWorkspace, WORKSPACES } from './switch-workspace';

const ORDER = ['main', 'draft', 'wiki'] as const;
/** Everything else looks the same there, so they have a color. */
const TONES = { main: undefined, draft: 'amber', wiki: 'teal' } as const;
const ICONS: Readonly<Record<AppSpace, LucideIcon>> = {
  main: House,
  draft: NotebookPen,
  wiki: BookText,
};
const keysTo = (space: AppSpace): string | undefined => {
  if (space === 'main') {
    return { main: undefined, draft: SHORTCUTS.switchWorkspace.keys, wiki: SHORTCUTS.goWiki.keys }[
      SPACE
    ];
  }
  return space === 'draft' ? SHORTCUTS.switchWorkspace.keys : SHORTCUTS.goWiki.keys;
};

/** Links, so that several workspaces can be open in tabs. */
const follow = (event: MouseEvent, space: AppSpace) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  if (space !== SPACE) void switchWorkspace(space);
};

/** Says in which workspace the user is, and leads to the others. */
export function WorkspaceSwitcher() {
  const chosen = useChosenWorkspace(({ space }) => space);
  return (
    <div role="group" aria-label="Workspace" className="flex rounded-md bg-active p-0.5">
      {ORDER.map((space) => {
        const isCurrent = space === chosen;
        const { name, path } = WORKSPACES[space];
        const link = (
          <a
            key={space}
            href={path}
            aria-current={isCurrent ? 'page' : undefined}
            data-tone={TONES[space]}
            onClick={(event) => follow(event, space)}
            className={cn(
              'flex h-6 items-center rounded-sm px-2 font-medium text-fg-muted hover:text-fg',
              isCurrent && 'bg-raised text-fg shadow-sm ring-1 ring-line-strong',
              isCurrent &&
                space !== 'main' &&
                'bg-tone-bg text-tone-fg ring-tone-line hover:text-tone-fg',
            )}
          >
            {name}
          </a>
        );
        return isCurrent ? (
          link
        ) : (
          <Tooltip key={space} label={`Go to ${name}`} shortcut={keysTo(space)}>
            {link}
          </Tooltip>
        );
      })}
    </div>
  );
}

/** The same in the narrow sidebar. */
export function WorkspaceSwitcherIcons() {
  return ORDER.map((space) => {
    const { name, path } = WORKSPACES[space];
    const Icon = ICONS[space];
    const isCurrent = space === SPACE;
    return (
      <Tooltip
        key={space}
        label={isCurrent ? name : `Go to ${name}`}
        shortcut={isCurrent ? undefined : keysTo(space)}
        side="right"
      >
        <a
          href={path}
          aria-label={isCurrent ? name : `Go to ${name}`}
          aria-current={isCurrent ? 'page' : undefined}
          data-tone={TONES[space]}
          onClick={(event) => follow(event, space)}
          className={cn(
            'flex size-7 items-center justify-center rounded-md text-fg-muted hover:bg-hover hover:text-fg',
            isCurrent && 'bg-active text-fg',
            isCurrent && space !== 'main' && 'bg-tone-bg text-tone-fg hover:text-tone-fg',
          )}
        >
          <Icon size={16} aria-hidden />
        </a>
      </Tooltip>
    );
  });
}
