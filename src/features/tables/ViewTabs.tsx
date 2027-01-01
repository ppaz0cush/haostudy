import { ChevronDown, Plus } from 'lucide-react';
import { useRef, type Ref } from 'react';
import type { Folder, Id, TableView } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button, IconButton } from '@/shared/ui/Button';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { openMenu, openPopover } from '@/shared/ui/overlays';
import { useFittingTabs } from './use-fitting-tabs';
import { useTabDrag } from './use-tab-drag';
import { openNewView, openViewName, viewActions, viewMenu } from './view-actions';

const TAB =
  'relative -mb-px flex h-9 max-w-44 min-w-0 items-center border-b-2 border-transparent px-2.5 font-medium text-fg-muted outline-offset-[-3px] hover:text-fg';

interface ViewTabsProps {
  folder: Folder;
  views: readonly TableView[];
  activeId: Id | undefined;
  onOpen: (viewId: Id) => void;
}

/** The table views of a folder as tabs in one line. Those that do not fit are in a list behind the last tab. */
export function ViewTabs({ folder, views, activeId, onOpen }: ViewTabsProps) {
  const { room, tail, ruler, shown } = useFittingTabs(
    views.map(({ name }) => name),
    views.findIndex(({ id }) => id === activeId),
  );
  // Until a removed tab is measured, there can be a place without one.
  const visible = shown.flatMap((index) => views[index] ?? []);
  const hidden = views.length - visible.length;
  const row = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const openNew = ({ id }: TableView) => onOpen(id);
  const { draggedId, target, dropZone, handleFor } = useTabDrag({
    ids: visible.map(({ id }) => id),
    places: shown.filter((index, position) => index === position).length,
    row,
    onMove: (id, behindId) => {
      const view = views.find((candidate) => candidate.id === id);
      if (view) viewActions.moveBehind(view, behindId);
    },
  });
  const openList = () => {
    const anchor = more.current ?? row.current;
    if (!anchor || !activeId) return;
    openPopover(anchor, (close) => (
      <OptionPicker
        label="Table views"
        placeholder="Find a table view…"
        multiple={false}
        options={views.map(({ id, name }) => ({ value: id, label: name }))}
        value={[activeId]}
        onChange={([id]) => id && onOpen(id)}
        onDone={close}
      />
    ));
  };
  useShortcut(SHORTCUTS.tableViews.keys, openList);

  return (
    <>
      <div ref={room} {...dropZone} className="flex min-w-0 flex-1 items-center @max-md:basis-full">
        <div
          ref={row}
          role="tablist"
          aria-label="Table views"
          className="flex min-w-0 items-center"
        >
          {visible.map((view, position) => {
            const { id, name } = view;
            return (
              <div
                key={id}
                role="presentation"
                {...handleFor(id, position)}
                className={cn(
                  'relative flex min-w-0 items-center',
                  id === draggedId && 'opacity-50',
                  position === target &&
                    'after:absolute after:inset-y-1.5 after:-right-px after:w-0.5 after:rounded-full after:bg-accent',
                  target === -1 &&
                    position === 0 &&
                    'before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-accent',
                )}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={id === activeId}
                  title={name}
                  onClick={({ currentTarget: tab }) =>
                    // A second click on the one that is open leads to what can be done with it.
                    id === activeId ? openMenu(tab, viewMenu(view, tab, openNew)) : onOpen(id)
                  }
                  onDoubleClick={({ currentTarget }) => openViewName(currentTarget, id)}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    const place = { x: event.clientX, y: event.clientY };
                    openMenu(place, viewMenu(view, event.currentTarget, openNew));
                  }}
                  className={cn(TAB, id === activeId && 'border-accent text-fg')}
                >
                  <span className="truncate">{name}</span>
                </button>
              </div>
            );
          })}
        </div>
        {hidden > 0 && <MoreButton ref={more} count={hidden} onClick={openList} />}
        <div ref={tail} className="flex shrink-0 items-center px-1">
          <IconButton
            icon={Plus}
            size="sm"
            label="New table view"
            onClick={({ currentTarget }) => openNewView(currentTarget, folder.id, openNew)}
          />
        </div>
      </div>
      <div aria-hidden="true" inert className="absolute inset-x-0 top-0 h-0 overflow-hidden">
        <div ref={ruler} className="flex w-max">
          {views.map(({ id, name }) => (
            <div key={id} className={TAB}>
              <span className="truncate">{name}</span>
            </div>
          ))}
          <MoreButton count={views.length} />
        </div>
      </div>
    </>
  );
}

function MoreButton({
  count,
  onClick,
  ref,
}: {
  count: number;
  onClick?: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <Button
      ref={ref}
      size="sm"
      variant="ghost"
      aria-haspopup="dialog"
      title="All table views"
      onClick={onClick}
      className="tabular-nums"
    >
      {count} more
      <ChevronDown size={13} aria-hidden />
    </Button>
  );
}
