import {
  ArrowDown,
  ArrowDownAZ,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpAZ,
  EyeOff,
  RotateCcw,
} from 'lucide-react';
import { useRef, useState, type DragEvent, type PointerEvent, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { Checkbox } from '../controls';
import type { MenuEntry } from '../menu-types';
import { openMenu } from '../overlays';
import { cellStyle, PINNED, PINNED_COLUMN, widthVariables } from './cell-style';
import { toggleSort, type DataTableColumn, type TableLayout } from './table-model';

interface DataTableHeaderProps<T> {
  columns: readonly DataTableColumn<T>[];
  layout: TableLayout;
  onLayoutChange: (patch: Partial<TableLayout>) => void;
  onReorder: (ids: string[]) => void;
  onHide: (id: string) => void;
  selectionState: 'none' | 'some' | 'all';
  onToggleAll: () => void;
  /** Behind the last column. */
  end?: ReactNode;
}

/** The borders between the headers, with which he changes their width, are above everything else there. */
const ABOVE_BORDERS = '@md:z-11';

interface Resize {
  id: string;
  startX: number;
  startWidth: number;
  min: number;
  /** The widths of all other columns from now on. */
  others: TableLayout['columnWidths'];
}

export function DataTableHeader<T>({
  columns,
  layout,
  onLayoutChange,
  onReorder,
  onHide,
  selectionState,
  onToggleAll,
  end,
}: DataTableHeaderProps<T>) {
  const row = useRef<HTMLDivElement>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [target, setTarget] = useState<{ id: string; isBehind: boolean } | null>(null);
  const resize = useRef<Resize | null>(null);

  /** During the drag only CSS variables change, so no row has to render again. */
  const showWidths = (widths: TableLayout['columnWidths']) => {
    const grid = row.current?.closest<HTMLElement>('[role=grid]');
    for (const [name, value] of Object.entries(widthVariables(columns, widths))) {
      grid?.style.setProperty(name, value);
    }
  };

  const startResize = (event: PointerEvent<HTMLElement>, column: DataTableColumn<T>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const widthOf = ({ id }: DataTableColumn<T>) =>
      row.current!.querySelector<HTMLElement>(`[data-column="${id}"]`)!.offsetWidth;
    // A column that grows in front of this one would take the change, and the border would stay where it is.
    const growing = columns
      .slice(0, columns.indexOf(column))
      .filter(({ id, grow }) => grow && layout.columnWidths[id] === undefined);
    resize.current = {
      id: column.id,
      startX: event.clientX,
      startWidth: widthOf(column),
      min: column.minWidth ?? 48,
      others: {
        ...layout.columnWidths,
        ...Object.fromEntries(growing.map((other) => [other.id, widthOf(other)])),
      },
    };
  };

  /** Null while the width is what it was, so that a click on the border changes nothing. */
  const widthsAt = (clientX: number): TableLayout['columnWidths'] | null => {
    const { id, startWidth, startX, min, others } = resize.current!;
    const width = Math.round(Math.max(min, startWidth + clientX - startX));
    return width === startWidth ? null : { ...others, [id]: width };
  };

  const endResize = (columnWidths: TableLayout['columnWidths'] | null) => {
    resize.current = null;
    if (columnWidths) onLayoutChange({ columnWidths });
    else showWidths(layout.columnWidths);
  };

  /** Puts a column where another one is, or behind that. */
  const place = (id: string, at: { id: string; isBehind: boolean }) => {
    const others = columns.flatMap((column) => (column.id === id ? [] : [column.id]));
    onReorder(others.toSpliced(others.indexOf(at.id) + (at.isBehind ? 1 : 0), 0, id));
  };

  const endDrag = () => {
    setDraggedId(null);
    setTarget(null);
  };
  const dragOver = (event: DragEvent<HTMLElement>, id: string) => {
    if (!draggedId) return;
    event.preventDefault();
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const isBehind = event.clientX > left + width / 2;
    if (target?.id !== id || target.isBehind !== isBehind) setTarget({ id, isBehind });
  };
  const drop = (event: DragEvent) => {
    if (!draggedId) return;
    event.preventDefault();
    if (target && target.id !== draggedId) place(draggedId, target);
    endDrag();
  };

  const openColumnMenu = (column: DataTableColumn<T>, anchor: { x: number; y: number }) => {
    const sorted = layout.sorting.find((entry) => entry.id === column.id);
    const index = columns.indexOf(column);
    const setSort = (desc: boolean) =>
      onLayoutChange({
        sorting: [
          ...layout.sorting.filter((entry) => entry.id !== column.id),
          { id: column.id, desc },
        ],
      });
    const before = columns[index - 1];
    const after = columns[index + 1];
    const entries: MenuEntry[] = [];
    if (column.compare) {
      entries.push(
        {
          label: 'Sort ascending',
          icon: ArrowDownAZ,
          checked: sorted?.desc === false,
          onSelect: () => setSort(false),
        },
        {
          label: 'Sort descending',
          icon: ArrowUpAZ,
          checked: sorted?.desc === true,
          onSelect: () => setSort(true),
        },
        { type: 'separator' },
      );
    }
    entries.push(
      {
        label: 'Move left',
        icon: ArrowLeft,
        disabled: !before,
        onSelect: () => before && place(column.id, { id: before.id, isBehind: false }),
      },
      {
        label: 'Move right',
        icon: ArrowRight,
        disabled: !after,
        onSelect: () => after && place(column.id, { id: after.id, isBehind: true }),
      },
      {
        label: 'Reset width',
        icon: RotateCcw,
        disabled: layout.columnWidths[column.id] === undefined,
        onSelect: () => {
          const columnWidths = { ...layout.columnWidths };
          delete columnWidths[column.id];
          onLayoutChange({ columnWidths });
        },
      },
    );
    if (column.hideable !== false) {
      entries.push({
        label: 'Hide column',
        icon: EyeOff,
        onSelect: () => onHide(column.id),
      });
    }
    const more = column.menuEntries?.(anchor) ?? [];
    if (more.length > 0) entries.push({ type: 'separator' }, ...more);
    openMenu(anchor, entries);
  };

  return (
    <div
      ref={row}
      role="row"
      className="sticky top-0 z-10 flex h-7.5 border-b border-line bg-bg text-xs font-medium text-fg-muted select-none"
    >
      <div
        role="columnheader"
        className={cn(
          PINNED,
          ABOVE_BORDERS,
          'left-0 flex w-9 shrink-0 items-center justify-center',
        )}
      >
        <Checkbox
          label="Select all rows"
          checked={selectionState === 'all'}
          indeterminate={selectionState === 'some'}
          onCheckedChange={onToggleAll}
        />
      </div>
      {columns.map((column) => {
        const position = layout.sorting.findIndex((entry) => entry.id === column.id);
        const sorted = layout.sorting[position];
        const SortIcon = sorted?.desc ? ArrowDown : ArrowUp;
        return (
          <div
            key={column.id}
            role="columnheader"
            data-column={column.id}
            aria-sort={sorted ? (sorted.desc ? 'descending' : 'ascending') : undefined}
            style={cellStyle(column)}
            className={cn(
              'group/header relative flex min-w-0',
              column.hideable === false && [PINNED, PINNED_COLUMN, ABOVE_BORDERS],
              draggedId === column.id && 'opacity-50',
              target?.id === column.id &&
                target.id !== draggedId &&
                'before:absolute before:inset-y-0 before:z-10 before:w-0.5 before:bg-accent',
              target?.isBehind ? 'before:right-0' : 'before:left-0',
            )}
            onDragOver={(event) => dragOver(event, column.id)}
            onDrop={drop}
            onContextMenu={(event) => {
              event.preventDefault();
              openColumnMenu(column, { x: event.clientX, y: event.clientY });
            }}
          >
            <button
              type="button"
              // The border beside it is for the width.
              draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move';
                setDraggedId(column.id);
              }}
              onDragEnd={endDrag}
              disabled={!column.compare}
              title={
                column.compare
                  ? `${column.header}: click to sort, Shift+click to add`
                  : column.header
              }
              onClick={(event) =>
                onLayoutChange({ sorting: toggleSort(layout.sorting, column, event.shiftKey) })
              }
              className={cn(
                'flex min-w-0 flex-1 items-center gap-1 px-2 outline-offset-[-2px] enabled:hover:bg-hover enabled:hover:text-fg',
                column.align === 'end' && 'justify-end',
                sorted && 'text-fg',
              )}
            >
              <span className="truncate">{column.header}</span>
              {sorted && <SortIcon size={12} aria-hidden className="shrink-0 text-accent" />}
              {sorted && layout.sorting.length > 1 && (
                <span className="text-2xs text-accent">{position + 1}</span>
              )}
            </button>
            <div
              aria-hidden
              onPointerDown={(event) => startResize(event, column)}
              onPointerMove={(event) => {
                if (resize.current) showWidths(widthsAt(event.clientX) ?? layout.columnWidths);
              }}
              onPointerUp={(event) => {
                if (resize.current) endResize(widthsAt(event.clientX));
              }}
              onPointerCancel={() => {
                if (resize.current) endResize(null);
              }}
              // Behind the last column it must not stick out, or the table could always be scrolled.
              className="absolute top-0 -right-1 z-10 h-full w-2 cursor-col-resize group-last/header:right-0 after:absolute after:top-1.5 after:bottom-1.5 after:left-1/2 after:w-px after:bg-line hover:after:w-0.5 hover:after:bg-accent"
            />
          </div>
        );
      })}
      {end && <div className="flex w-(--row-end) shrink-0 items-center justify-center">{end}</div>}
    </div>
  );
}
