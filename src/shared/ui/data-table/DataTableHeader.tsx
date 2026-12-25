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
import { useRef } from 'react';
import type { TableLayout } from '@/domain';
import { cn } from '../../lib/cn';
import { Checkbox } from '../controls';
import type { MenuEntry } from '../menu-types';
import { openMenu } from '../overlays';
import { cellStyle, columnVariable } from './cell-style';
import { moveColumn, toggleSort, type DataTableColumn } from './table-model';

interface DataTableHeaderProps<T> {
  columns: readonly DataTableColumn<T>[];
  allColumns: readonly DataTableColumn<T>[];
  layout: TableLayout;
  onLayoutChange: (patch: Partial<TableLayout>) => void;
  selectionState: 'none' | 'some' | 'all';
  onToggleAll: () => void;
}

export function DataTableHeader<T>({
  columns,
  allColumns,
  layout,
  onLayoutChange,
  selectionState,
  onToggleAll,
}: DataTableHeaderProps<T>) {
  const row = useRef<HTMLDivElement>(null);
  const resize = useRef<{ id: string; startX: number; startWidth: number; min: number } | null>(
    null,
  );

  /** During the drag only a CSS variable changes, so no row has to render again. */
  const widthAt = (clientX: number) => {
    const { startWidth, startX, min } = resize.current!;
    return Math.round(Math.max(min, startWidth + clientX - startX));
  };
  const setWidthVariable = (id: string, width: number) =>
    row.current
      ?.closest<HTMLElement>('[role=grid]')
      ?.style.setProperty(columnVariable(id), `${width}px`);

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
    const move = (offset: -1 | 1) =>
      onLayoutChange({
        columnOrder: moveColumn(allColumns, layout, column.id, offset),
      });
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
      { label: 'Move left', icon: ArrowLeft, disabled: index === 0, onSelect: () => move(-1) },
      {
        label: 'Move right',
        icon: ArrowRight,
        disabled: index === columns.length - 1,
        onSelect: () => move(1),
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
        onSelect: () => onLayoutChange({ hiddenColumns: [...layout.hiddenColumns, column.id] }),
      });
    }
    openMenu(anchor, entries);
  };

  return (
    <div
      ref={row}
      role="row"
      className="sticky top-0 z-10 flex h-7.5 border-b border-line bg-bg text-xs font-medium text-fg-muted select-none"
    >
      <div role="columnheader" className="flex w-9 shrink-0 items-center justify-center">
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
            aria-sort={sorted ? (sorted.desc ? 'descending' : 'ascending') : undefined}
            style={cellStyle(column)}
            className="group/header relative flex min-w-0"
            onContextMenu={(event) => {
              event.preventDefault();
              openColumnMenu(column, { x: event.clientX, y: event.clientY });
            }}
          >
            <button
              type="button"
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
              onPointerDown={(event) => {
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                resize.current = {
                  id: column.id,
                  startX: event.clientX,
                  startWidth: event.currentTarget.parentElement!.offsetWidth,
                  min: column.minWidth ?? 48,
                };
              }}
              onPointerMove={(event) => {
                if (resize.current) setWidthVariable(column.id, widthAt(event.clientX));
              }}
              onPointerUp={(event) => {
                if (!resize.current) return;
                const width = widthAt(event.clientX);
                resize.current = null;
                onLayoutChange({ columnWidths: { ...layout.columnWidths, [column.id]: width } });
              }}
              // Behind the last column it must not stick out, or the table could always be scrolled.
              className="absolute top-0 -right-1 z-10 h-full w-2 cursor-col-resize group-last/header:right-0 after:absolute after:top-1.5 after:bottom-1.5 after:left-1/2 after:w-px after:bg-line hover:after:w-0.5 hover:after:bg-accent"
            />
          </div>
        );
      })}
    </div>
  );
}
