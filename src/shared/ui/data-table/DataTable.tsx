import { useVirtualizer } from '@tanstack/react-virtual';
import {
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import type { TableLayout } from '@/domain';
import { UI } from '../../config/ui-config';
import { usePreferences } from '../../preferences';
import type { MenuEntry, PopupAnchor } from '../menu-types';
import { openMenu } from '../overlays';
import { columnVariable } from './cell-style';
import { DataTableHeader } from './DataTableHeader';
import { DataTableGroupRow, DataTableRow } from './DataTableRow';
import { visibleColumns, type ArrangedRows, type DataTableColumn } from './table-model';

interface DataTableProps<T extends { id: string }> {
  label: string;
  rows: ArrangedRows<T>;
  columns: readonly DataTableColumn<T>[];
  layout: TableLayout;
  onLayoutChange: (patch: Partial<TableLayout>) => void;
  onOpen: (row: T) => void;
  /** The row shown in the side panel. */
  openId?: string | null;
  selection: ReadonlySet<string>;
  onSelectionChange: (selection: ReadonlySet<string>) => void;
  onToggleGroup?: (key: string) => void;
  /** Actions for one row, or for the whole selection when the clicked row is part of it. */
  getMenu?: (rows: T[], anchor: PopupAnchor) => MenuEntry[];
  /** Extra keys for the active row. `cell` finds the element an editor should attach to. */
  onRowKey?: (event: KeyboardEvent, row: T, cell: (columnId: string) => HTMLElement) => void;
  /** Tables with the same key resume at the same scroll position. */
  scrollKey: string;
  empty: ReactNode;
}

const scrollPositions = new Map<string, number>();

/** Virtualized table with sorting, grouping, resizable columns, selection and keyboard control. */
export function DataTable<T extends { id: string }>({
  label,
  rows: { items, orderedIds },
  columns: allColumns,
  layout,
  onLayoutChange,
  onOpen,
  openId = null,
  selection,
  onSelectionChange,
  onToggleGroup,
  getMenu,
  onRowKey,
  scrollKey,
  empty,
}: DataTableProps<T>) {
  // The virtualizer stays the same object while its rows change, so memoized rows would be outdated.
  'use no memo';
  const rowHeight = UI.table.rowHeight[usePreferences((state) => state.density)];
  const idPrefix = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const rangeAnchor = useRef<string | null>(null);
  const columns = useMemo(() => visibleColumns(allColumns, layout), [allColumns, layout]);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => rowHeight,
    overscan: UI.table.overscan,
    initialOffset: () => scrollPositions.get(scrollKey) ?? 0,
    getItemKey: (index) => items[index]?.key ?? index,
    scrollMargin: 0,
  });
  useEffect(() => virtualizer.measure(), [virtualizer, rowHeight]);

  const activeIndex = items.findIndex((item) => item.key === activeKey);

  // Follow the side panel when it steps to another item.
  const revealOpenRow = useEffectEvent((id: string) => {
    const index = items.findIndex((item) => item.kind === 'row' && item.row.id === id);
    const item = items[index];
    if (!item || (items[activeIndex]?.kind === 'row' && activeRow?.id === id)) return;
    setActiveKey(item.key);
    virtualizer.scrollToIndex(index, { align: 'auto' });
  });
  useEffect(() => {
    if (openId) revealOpenRow(openId);
  }, [openId]);

  const activeItem = items[activeIndex];
  const activeRow = activeItem?.kind === 'row' ? activeItem.row : undefined;

  const moveTo = (index: number, extend: boolean) => {
    const step = index >= activeIndex ? 1 : -1;
    let target = Math.max(0, Math.min(items.length - 1, index));
    while (items[target] && items[target]!.kind !== 'row') target += step;
    const item = items[target];
    if (item?.kind !== 'row') return;
    if (extend) {
      const next = new Set(selection);
      if (activeRow) next.add(activeRow.id);
      next.add(item.row.id);
      onSelectionChange(next);
    }
    setActiveKey(item.key);
    virtualizer.scrollToIndex(target, { align: 'auto' });
  };

  const toggle = (id: string, range: boolean) => {
    const next = new Set(selection);
    const from = rangeAnchor.current ? orderedIds.indexOf(rangeAnchor.current) : -1;
    if (range && from >= 0) {
      const to = orderedIds.indexOf(id);
      for (const rowId of orderedIds.slice(Math.min(from, to), Math.max(from, to) + 1)) {
        next.add(rowId);
      }
    } else if (!next.delete(id)) {
      next.add(id);
    }
    rangeAnchor.current = id;
    onSelectionChange(next);
  };

  const menuRows = (row: T): T[] =>
    selection.has(row.id)
      ? items.flatMap((item) =>
          item.kind === 'row' && selection.has(item.row.id) ? [item.row] : [],
        )
      : [row];

  const showMenu = (row: T, anchor: PopupAnchor) => {
    if (getMenu) openMenu(anchor, getMenu(menuRows(row), anchor));
  };

  const cellOf = (key: string, columnId: string): HTMLElement => {
    const row = document.getElementById(`${idPrefix}${key}`);
    return (
      row?.querySelector<HTMLElement>(`[data-column="${columnId}"]`) ?? row ?? scroller.current!
    );
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    const page = Math.max(1, Math.floor((scroller.current?.clientHeight ?? 0) / rowHeight) - 2);
    const moves: Record<string, number> = {
      ArrowDown: activeIndex + 1,
      ArrowUp: activeIndex < 0 ? 0 : activeIndex - 1,
      PageDown: activeIndex + page,
      PageUp: activeIndex - page,
      Home: 0,
      End: items.length - 1,
    };
    if (event.key in moves && !event.altKey) {
      event.preventDefault();
      moveTo(moves[event.key]!, event.shiftKey);
    } else if ((event.ctrlKey || event.metaKey) && event.key === 'a') {
      event.preventDefault();
      onSelectionChange(new Set(orderedIds));
    } else if (event.key === 'Escape' && selection.size > 0) {
      event.preventDefault();
      onSelectionChange(new Set());
    } else if (activeRow && activeItem) {
      if (event.key === 'Enter') {
        event.preventDefault();
        onOpen(activeRow);
      } else if (event.key === 'x' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        toggle(activeRow.id, false);
      } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        event.preventDefault();
        const rect = cellOf(activeItem.key, columns[0]?.id ?? '').getBoundingClientRect();
        showMenu(activeRow, { x: rect.left + 24, y: rect.bottom });
      } else {
        onRowKey?.(event, activeRow, (columnId) => cellOf(activeItem.key, columnId));
      }
    }
  };

  const widths = Object.fromEntries(
    columns.map((column) => [
      columnVariable(column.id),
      `${layout.columnWidths[column.id] ?? column.width}px`,
    ]),
  );
  const selectedVisible = orderedIds.filter((id) => selection.has(id)).length;
  const allSelected = orderedIds.length > 0 && selectedVisible === orderedIds.length;

  return (
    <div
      ref={scroller}
      role="grid"
      tabIndex={0}
      aria-label={label}
      aria-rowcount={orderedIds.length}
      aria-multiselectable
      aria-activedescendant={activeItem ? `${idPrefix}${activeItem.key}` : undefined}
      onKeyDown={onKeyDown}
      onScroll={(event) => scrollPositions.set(scrollKey, event.currentTarget.scrollTop)}
      style={widths}
      className="relative min-h-0 flex-1 overflow-auto outline-none focus-visible:shadow-[inset_0_1px_0_var(--accent)]"
    >
      <div className="w-max min-w-full">
        <DataTableHeader
          columns={columns}
          allColumns={allColumns}
          layout={layout}
          onLayoutChange={onLayoutChange}
          selectionState={allSelected ? 'all' : selectedVisible > 0 ? 'some' : 'none'}
          onToggleAll={() => onSelectionChange(allSelected ? new Set() : new Set(orderedIds))}
        />
        {items.length === 0 ? (
          empty
        ) : (
          <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((virtualRow) => {
              const item = items[virtualRow.index];
              if (!item) return null;
              if (item.kind === 'group') {
                return (
                  <DataTableGroupRow
                    key={item.key}
                    item={item}
                    offset={virtualRow.start}
                    height={rowHeight}
                    onToggle={() => onToggleGroup?.(item.group.key)}
                  />
                );
              }
              const { row, key } = item;
              return (
                <DataTableRow
                  key={key}
                  id={`${idPrefix}${key}`}
                  row={row}
                  columns={columns}
                  offset={virtualRow.start}
                  height={rowHeight}
                  active={key === activeKey}
                  open={row.id === openId}
                  selected={selection.has(row.id)}
                  onSelect={(event) =>
                    toggle(row.id, 'shiftKey' in event && Boolean(event.shiftKey))
                  }
                  onClick={(event: MouseEvent) => {
                    if (event.defaultPrevented) return;
                    if (event.ctrlKey || event.metaKey) return toggle(row.id, false);
                    if (event.shiftKey) return toggle(row.id, true);
                    setActiveKey(key);
                    onOpen(row);
                  }}
                  onContextMenu={(event) => {
                    if (!getMenu) return;
                    event.preventDefault();
                    setActiveKey(key);
                    showMenu(row, { x: event.clientX, y: event.clientY });
                  }}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
