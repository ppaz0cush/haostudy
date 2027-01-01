import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual';
import {
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import type { TableLayout } from '@/domain';
import { UI } from '../../config/ui-config';
import { lineHeightOf, usePreferences } from '../../preferences';
import { widthVariables } from './cell-style';
import { DataTableHeader } from './DataTableHeader';
import { DataTableGroupRow, DataTableRow } from './DataTableRow';
import {
  linesOfItems,
  nearestRow,
  pageEnd,
  placeOf,
  visibleColumns,
  type ArrangedRows,
  type DataTableColumn,
} from './table-model';
import { useRowControl, type RowControlProps } from './use-row-control';

/** Gives the keyboard to the table and activates a row. */
export interface DataTableHandle {
  focusFirst: () => void;
  /** The one below the active row. */
  focusNext: () => void;
}

interface DataTableProps<T extends { id: string }> extends RowControlProps<T> {
  ref?: Ref<DataTableHandle>;
  label: string;
  rows: ArrangedRows<T>;
  columns: readonly DataTableColumn<T>[];
  layout: TableLayout;
  onLayoutChange: (patch: Partial<TableLayout>) => void;
  /** The row shown in the side panel. */
  openId?: string | null;
  onToggleGroup?: (key: string) => void;
  /** Tables with the same key resume at the same scroll position. */
  scrollKey: string;
  empty: ReactNode;
  /** Behind the last column. */
  headerEnd?: ReactNode;
  /** Below the last row. */
  footer?: ReactNode;
}

const scrollPositions = new Map<string, number>();
const SCROLLBAR = 12;

/** Virtualized table with sorting, grouping, resizable columns, selection and keyboard control. */
export function DataTable<T extends { id: string }>({
  ref,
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
  headerEnd,
  footer,
}: DataTableProps<T>) {
  // The virtualizer stays the same object while its rows change, so memoized rows would be outdated.
  'use no memo';
  const rowHeight = UI.table.rowHeight[usePreferences((state) => state.density)];
  const idPrefix = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const columns = useMemo(() => visibleColumns(allColumns, layout), [allColumns, layout]);
  const lineHeight = lineHeightOf(usePreferences((state) => state.interfaceScale));
  const heights = useMemo(
    () => linesOfItems(items, columns).map((lines) => rowHeight + (lines - 1) * lineHeight),
    [items, columns, rowHeight, lineHeight],
  );
  /** Another function makes the virtualizer compute the place of every row again. So it is a new one exactly when a height has changed. */
  const rowsToPlace = useMemo(
    () => ({
      keyOf: (index: number) => items[index]?.key ?? index,
      heightOf: (index: number) => heights[index] ?? rowHeight,
    }),
    [items, heights, rowHeight],
  );

  const activeIndex = items.findIndex((item) => item.key === activeKey);
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroller.current,
    estimateSize: rowsToPlace.heightOf,
    overscan: UI.table.overscan,
    initialOffset: () => scrollPositions.get(scrollKey) ?? 0,
    getItemKey: rowsToPlace.keyOf,
    // The active row is always there, however far it is away: somebody may be typing in it.
    rangeExtractor: (range) => {
      const indexes = defaultRangeExtractor(range);
      if (activeIndex < 0 || indexes.includes(activeIndex)) return indexes;
      return [...indexes, activeIndex].toSorted((a, b) => a - b);
    },
    scrollMargin: 0,
    // The header takes away this much of the height, and a horizontal scrollbar some more.
    scrollPaddingEnd: UI.table.headerHeight + SCROLLBAR,
  });
  /** The rows when the active one was last among them. An edit can move it out of the table. */
  const itemsWithActive = useRef(items);
  useEffect(() => {
    if (activeIndex >= 0) itemsWithActive.current = items;
  });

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

  const moveTo = (index: number, step: 1 | -1, extend: boolean) => {
    const target = nearestRow(items, index, step);
    const item = items[target];
    if (item?.kind !== 'row') return;
    if (extend) control.extendTo(activeRow, item.row);
    setActiveKey(item.key);
    virtualizer.scrollToIndex(target, { align: 'auto' });
  };

  /** Without an active row, the keys go on between the rows where the last one was. */
  const place = () =>
    activeItem ? activeIndex : placeOf(activeKey, itemsWithActive.current, items);
  const placeBelow = () => (activeItem ? activeIndex + 1 : place());

  const focusRow = (index: number) => {
    scroller.current?.focus({ preventScroll: true });
    moveTo(index, 1, false);
  };
  useImperativeHandle(ref, () => ({
    focusFirst: () => focusRow(0),
    focusNext: () => focusRow(placeBelow()),
  }));

  const cellOf = (key: string, columnId: string): HTMLElement => {
    const row = document.getElementById(`${idPrefix}${key}`);
    return (
      row?.querySelector<HTMLElement>(`[data-column="${columnId}"]`) ?? row ?? scroller.current!
    );
  };

  const control = useRowControl<T>({
    orderedIds,
    selection,
    onSelectionChange,
    onOpen,
    getMenu,
    onRowKey,
    activate: setActiveKey,
    focus: () => scroller.current?.focus({ preventScroll: true }),
    cellOf: (key, columnId) => cellOf(key, columnId || (columns[0]?.id ?? '')),
  });

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    const room = (scroller.current?.clientHeight ?? 0) - 2 * rowHeight;
    const moves: Record<string, [index: number, step: 1 | -1]> = {
      ArrowDown: [placeBelow(), 1],
      ArrowUp: [place() - 1, -1],
      PageDown: [pageEnd(heights, place(), 1, room), 1],
      PageUp: [pageEnd(heights, place(), -1, room), -1],
      Home: [0, 1],
      End: [items.length - 1, -1],
    };
    if (event.key in moves && !event.altKey) {
      event.preventDefault();
      moveTo(...moves[event.key]!, event.shiftKey);
    } else {
      control.onKey(
        event,
        activeItem && activeRow ? { key: activeItem.key, row: activeRow } : null,
      );
    }
  };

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
      onScroll={({ currentTarget: grid }) => {
        scrollPositions.set(scrollKey, grid.scrollTop);
        grid.toggleAttribute('data-scrolled', grid.scrollLeft > 0);
      }}
      style={{
        ...widthVariables(columns, layout.columnWidths),
        ['--cell-top' as string]: `${(rowHeight - lineHeight) / 2}px`,
        // Rows leave the same room free, or their columns would not be below the headers.
        ['--row-end' as string]: headerEnd ? '2rem' : '0px',
      }}
      className="group/grid relative min-h-0 flex-1 overflow-auto outline-none focus-visible:shadow-[inset_0_1px_0_var(--accent)]"
    >
      <div className="w-max min-w-full">
        <DataTableHeader
          columns={columns}
          allColumns={allColumns}
          layout={layout}
          onLayoutChange={onLayoutChange}
          selectionState={allSelected ? 'all' : selectedVisible > 0 ? 'some' : 'none'}
          onToggleAll={() => onSelectionChange(allSelected ? new Set() : new Set(orderedIds))}
          end={headerEnd}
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
                  itemKey={key}
                  row={row}
                  columns={columns}
                  offset={virtualRow.start}
                  height={virtualRow.size}
                  active={key === activeKey}
                  open={row.id === openId}
                  selected={selection.has(row.id)}
                  actions={control.actions}
                />
              );
            })}
          </div>
        )}
        {footer}
      </div>
    </div>
  );
}
