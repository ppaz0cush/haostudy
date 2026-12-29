import { ArrowLeftRight } from 'lucide-react';
import type { MouseEvent } from 'react';
import type { Space } from '@/domain';
import { SPACE } from '@/shared/config/space';
import { cn } from '@/shared/lib/cn';
import { SHORTCUTS } from '@/shared/shortcuts';
import { Tooltip } from '@/shared/ui/Tooltip';
import { OTHER, switchWorkspace, useChosenWorkspace, WORKSPACES } from './switch-workspace';

/** Links, so that both workspaces can be open in two tabs. */
const follow = (event: MouseEvent, space: Space) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  if (space !== SPACE) void switchWorkspace();
};

/** Says in which workspace the user is, and leads to the other one. Draft has a color, because everything else looks the same there. */
export function WorkspaceSwitcher() {
  const chosen = useChosenWorkspace(({ space }) => space);
  return (
    <div role="group" aria-label="Workspace" className="flex rounded-md bg-active p-0.5">
      {(['main', 'draft'] as const).map((space) => {
        const isCurrent = space === chosen;
        const { name, path } = WORKSPACES[space];
        const link = (
          <a
            key={space}
            href={path}
            aria-current={isCurrent ? 'page' : undefined}
            data-tone={space === 'draft' ? 'amber' : undefined}
            onClick={(event) => follow(event, space)}
            className={cn(
              'flex h-6 items-center rounded-sm px-2.5 font-medium text-fg-muted hover:text-fg',
              isCurrent && 'bg-raised text-fg shadow-sm ring-1 ring-line-strong',
              isCurrent &&
                space === 'draft' &&
                'bg-tone-bg text-tone-fg ring-tone-line hover:text-tone-fg',
            )}
          >
            {name}
          </a>
        );
        return isCurrent ? (
          link
        ) : (
          <Tooltip key={space} label={`Go to ${name}`} shortcut={SHORTCUTS.switchWorkspace.keys}>
            {link}
          </Tooltip>
        );
      })}
    </div>
  );
}

/** The same in the narrow sidebar. */
export function WorkspaceSwitcherIcon() {
  const { name, path } = WORKSPACES[OTHER];
  return (
    <Tooltip label={`Go to ${name}`} shortcut={SHORTCUTS.switchWorkspace.keys} side="right">
      <a
        href={path}
        aria-label={`Go to ${name}`}
        data-tone="amber"
        onClick={(event) => follow(event, OTHER)}
        className={cn(
          'flex size-7 items-center justify-center rounded-md text-fg-muted hover:bg-hover hover:text-fg',
          SPACE === 'draft' && 'bg-tone-bg text-tone-fg hover:text-tone-fg',
        )}
      >
        <ArrowLeftRight size={16} aria-hidden />
      </a>
    </Tooltip>
  );
}
