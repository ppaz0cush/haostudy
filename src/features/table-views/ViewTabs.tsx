import {
  ArrowLeftToLine,
  ChevronDown,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useRef, type ReactNode, type Ref } from 'react';
import type { Id } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button, IconButton } from '@/shared/ui/Button';
import { OptionEditor } from '@/shared/ui/OptionEditor';
import { openMenu, openPopover } from '@/shared/ui/overlays';
import { useFittingTabs } from './use-fitting-tabs';
import { useTabDrag } from './use-tab-drag';
import {
  useTableView,
  type TableView,
  type TableViewStore,
  type AnyFilter,
} from './use-table-view';
import { ViewList } from './ViewList';

interface ViewTabsProps {
  view: Pick<
    TableView<object>,
    | 'source'
    | 'views'
    | 'activeViewId'
    | 'isModified'
    | 'selectView'
    | 'updateView'
    | 'moveView'
    | 'deleteView'
    | 'canDelete'
  >;
  actions?: ReactNode;
}

const TAB =
  'relative -mb-px flex h-9 max-w-44 min-w-0 items-center border-b-2 border-transparent px-2.5 font-medium text-fg-muted outline-offset-[-3px] hover:text-fg';

interface ViewNameProps {
  source: TableViewStore<AnyFilter>;
  /** Without it, the name is for a new view. */
  id?: Id;
  onDone: () => void;
}

function ViewName({ source, id, onDone }: ViewNameProps) {
  const { views, renameView, saveAs } = useTableView(source);
  return (
    <OptionEditor
      label="View name"
      name={views.find((view) => view.id === id)?.name ?? ''}
      onRename={(name) => (id ? renameView(id, name) : saveAs(name))}
      onDone={onDone}
    />
  );
}

/** In a popover, because the row may have no room for a field. */
const askForName = (anchor: HTMLElement, source: TableViewStore<AnyFilter>, id?: Id) =>
  openPopover(anchor, (close) => <ViewName source={source} id={id} onDone={close} />);

/**
 * Saved views as tabs in one line. Those that do not fit are in a list behind the last tab, where
 * every view can be found by its name.
 */
export function ViewTabs({ view, actions }: ViewTabsProps) {
  const { views, activeViewId, isModified } = view;
  const { room, tail, ruler, shown } = useFittingTabs(
    views.map(({ name }) => name),
    views.findIndex(({ id }) => id === activeViewId),
  );
  // Until a removed tab is measured, there can be a place without one.
  const visible = shown.flatMap((index) => views[index] ?? []);
  const hidden = views.length - visible.length;
  const row = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const { draggedId, target, dropZone, handleFor } = useTabDrag({
    ids: visible.map(({ id }) => id),
    places: shown.filter((index, position) => index === position).length,
    row,
    onMove: view.moveView,
  });

  const openList = () =>
    openPopover(more.current ?? row.current!, (close) => (
      <ViewList source={view.source} onClose={close} />
    ));
  useShortcut(SHORTCUTS.tableViews.keys, openList);

  return (
    <div className="relative flex shrink-0 items-center border-b border-line px-3 @max-md:flex-wrap">
      <div ref={room} {...dropZone} className="flex min-w-0 flex-1 items-center @max-md:basis-full">
        <div ref={row} role="tablist" aria-label="Views" className="flex min-w-0 items-center">
          {visible.map(({ id, name }, position) => (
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
                aria-selected={id === activeViewId}
                title={name}
                // The current one would lose changes to its filters; Reset is there for that.
                onClick={() => id !== activeViewId && view.selectView(id)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  const tab = event.currentTarget;
                  openMenu({ x: event.clientX, y: event.clientY }, [
                    {
                      label: 'Rename view',
                      icon: Pencil,
                      onSelect: () => askForName(tab, view.source, id),
                    },
                    {
                      label: 'Move to the front',
                      icon: ArrowLeftToLine,
                      disabled: views[0]?.id === id,
                      onSelect: () => view.moveView(id, null),
                    },
                    { type: 'separator' },
                    {
                      label: 'Delete view',
                      icon: Trash2,
                      danger: true,
                      disabled: !view.canDelete,
                      onSelect: () => view.deleteView(id),
                    },
                  ]);
                }}
                className={cn(TAB, id === activeViewId && 'border-accent text-fg')}
              >
                <span className="truncate">{name}</span>
                {id === activeViewId && isModified && (
                  // In the margin, so that no tab moves when it appears.
                  <span
                    title="Changed since it was saved"
                    className="absolute top-2 right-0.5 size-1.5 rounded-full bg-accent"
                  />
                )}
              </button>
            </div>
          ))}
        </div>
        {hidden > 0 && <MoreButton ref={more} count={hidden} onClick={openList} />}
        {/* Wide enough for everything that comes and goes here, or the tabs would jump. */}
        <div
          ref={tail}
          className="flex min-w-52 shrink-0 items-center gap-1 pl-1 @max-4xl:min-w-25 @max-md:min-w-0"
        >
          <IconButton
            icon={Plus}
            size="sm"
            label="Save current filters as a new view"
            onClick={(event) => askForName(event.currentTarget, view.source)}
          />
          {isModified && (
            <>
              <Button
                size="sm"
                variant="ghost"
                icon={RefreshCw}
                title="Save the changes to this view"
                onClick={view.updateView}
              >
                <span className="@max-4xl:sr-only">Update view</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={RotateCcw}
                title="Go back to how it was saved"
                onClick={() => view.selectView(activeViewId)}
              >
                <span className="@max-4xl:sr-only">Reset</span>
              </Button>
            </>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 pl-3 @max-md:pb-1.5 @max-md:pl-0">
        {actions}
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
    </div>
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
      title="All views"
      onClick={onClick}
      className="tabular-nums"
    >
      {count} more
      <ChevronDown size={13} aria-hidden />
    </Button>
  );
}
