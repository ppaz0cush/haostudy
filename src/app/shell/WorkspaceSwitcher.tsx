import {
  BookText,
  Check,
  ChevronsUpDown,
  Globe,
  House,
  Leaf,
  NotebookPen,
  SquareTerminal,
  type LucideIcon,
} from 'lucide-react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { TAB, type Tab } from '@/shared/config/space';
import { cn } from '@/shared/lib/cn';
import { formatShortcut, SHORTCUTS } from '@/shared/shortcuts';
import { Kbd } from '@/shared/ui/Kbd';
import { openPopover } from '@/shared/ui/overlays';
import { Tooltip } from '@/shared/ui/Tooltip';
import { switchWorkspace, useChosenWorkspace, WORKSPACES } from './switch-workspace';

const ORDER = ['main', 'draft', 'wiki', 'tech', 'life', 'render'] as const;
/** Everything else looks the same in the workspaces, and what is in Render is public. So they have a color. */
const TONES = {
  main: undefined,
  draft: 'amber',
  wiki: 'teal',
  tech: 'blue',
  life: 'green',
  render: 'purple',
} as const;
const ICONS: Readonly<Record<Tab, LucideIcon>> = {
  main: House,
  draft: NotebookPen,
  wiki: BookText,
  tech: SquareTerminal,
  life: Leaf,
  render: Globe,
};
const ABOUT: Readonly<Record<Tab, string>> = {
  main: 'Everything you learn',
  draft: 'Idea in life',
  wiki: 'System design, with diagrams',
  tech: 'What you learn and practice',
  life: 'Everything outside of work',
  render: 'HTML pages with a public link',
};
/** The keys that lead from Main to another one also lead back. */
const KEYS = {
  main: undefined,
  draft: SHORTCUTS.switchWorkspace.keys,
  wiki: SHORTCUTS.goWiki.keys,
  tech: undefined,
  life: undefined,
  render: SHORTCUTS.goRender.keys,
} as const;
const keysTo = (space: Tab) => (space === TAB ? undefined : KEYS[space === 'main' ? TAB : space]);

/** Links, so that several workspaces can be open in tabs. */
const follow = (event: MouseEvent, space: Tab, close: () => void) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  close();
  if (space !== TAB) void switchWorkspace(space);
};

function moveFocus(event: KeyboardEvent<HTMLElement>): void {
  const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
  if (step === 0) return;
  event.preventDefault();
  const links = [...event.currentTarget.querySelectorAll('a')];
  const at = links.findIndex((link) => link === document.activeElement);
  links.at((at + step) % links.length)?.focus();
}

function Workspaces({ close }: { close: () => void }) {
  return (
    <div role="group" aria-label="Workspaces" onKeyDown={moveFocus} className="w-72 p-1.5">
      {ORDER.map((space) => {
        const { name, path } = WORKSPACES[space];
        const isCurrent = space === TAB;
        const keys = keysTo(space);
        return (
          <a
            key={space}
            href={path}
            aria-label={name}
            aria-current={isCurrent ? 'page' : undefined}
            onClick={(event) => follow(event, space, close)}
            className="flex items-center gap-3 rounded-md p-2 outline-none hover:bg-hover focus-visible:bg-hover"
          >
            <Tile space={space} className="size-8" />
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-fg">{name}</span>
              <span className="block truncate text-xs text-fg-faint">{ABOUT[space]}</span>
            </span>
            {isCurrent && <Check size={15} aria-hidden className="text-accent" />}
            {keys && <Kbd>{formatShortcut(keys)}</Kbd>}
          </a>
        );
      })}
    </div>
  );
}

function Tile({ space, className }: { space: Tab; className: string }) {
  const Icon = ICONS[space];
  return (
    <span
      data-tone={TONES[space]}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md',
        space === 'main' ? 'bg-active text-fg-muted' : 'bg-tone-bg text-tone-fg',
        className,
      )}
    >
      <Icon size={15} aria-hidden />
    </span>
  );
}

/** Says in which workspace the user is, and leads to the others. */
export function WorkspaceSwitcher({ iconOnly = false }: { iconOnly?: boolean }) {
  // Already the other one while this page is being left, so that he sees that it was heard.
  const space = useChosenWorkspace((state) => state.space);
  const { name } = WORKSPACES[space];
  const button = (
    <button
      type="button"
      aria-label={`Workspace: ${name}`}
      aria-haspopup="dialog"
      onClick={(event) => openPopover(event.currentTarget, (close) => <Workspaces close={close} />)}
      className={cn(
        'flex items-center rounded-md hover:bg-hover',
        !iconOnly && 'h-8 min-w-0 gap-2 pr-1.5 pl-1',
      )}
    >
      <Tile space={space} className={iconOnly ? 'size-7' : 'size-6'} />
      {!iconOnly && (
        <>
          <span className="truncate font-semibold text-fg">{name}</span>
          <ChevronsUpDown size={13} aria-hidden className="shrink-0 text-fg-faint" />
        </>
      )}
    </button>
  );
  return iconOnly ? (
    <Tooltip label={`Workspace: ${name}`} side="right">
      {button}
    </Tooltip>
  ) : (
    button
  );
}
