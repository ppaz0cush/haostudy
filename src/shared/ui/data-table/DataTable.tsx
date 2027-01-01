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
import { UI } from '../../config/ui-config';
import { lineHeightOf, usePreferences } from '../../preferences';
import { widthVariables } from './cell-style';
import { DataTableHeader } from './DataTableHeader';
import { DataTableRow } from './DataTableRow';
import {
  linesOfRows,
  pageEnd,
  placeOf,
  type DataTableColumn,
  type TableLayout,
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
  /** In their order. */
  rows: readonly T[];
  /** Those that are shown, in their order. */
  columns: readonly DataTableColumn<T>[];
  layout: TableLayout;
  onLayoutChange: (patch: Partial<TableLayout>) => void;
  /** The same columns in another order. */
  onReorder: (ids: string[]) => void;
  onHide: (id: string) => void;
  /** The row shown in the side panel. */
  openId?: string | null;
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

/** Virtualized table with sorting, resizable columns, selection and keyboard control. */
export function DataTable<T extends { id: string }>({
  ref,
  label,
  rows,
  columns,
  layout,
  onLayoutChange,
  onReorder,
  onHide,
  onOpen,
  openId = null,
  selection,
  onSelectionChange,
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
  const [activeId, setActiveId] = useState<string | null>(null);
  const orderedIds = useMemo(() => rows.map(({ id }) => id), [rows]);
  const lineHeight = lineHeightOf(usePreferences((state) => state.interfaceScale));
  const heights = useMemo(
    () => linesOfRows(rows, columns).map((lines) => rowHeight + (lines - 1) * lineHeight),
    [rows, columns, rowHeight, lineHeight],
  );
  /** Another function makes the virtualizer compute the place of every row again. So it is a new one exactly when a height has changed. */
  const rowsToPlace = useMemo(
    () => ({
      keyOf: (index: number) => rows[index]?.id ?? index,
      heightOf: (index: number) => heights[index] ?? rowHeight,
    }),
    [rows, heights, rowHeight],
  );

  const activeIndex = orderedIds.indexOf(activeId ?? '');
  const activeRow = rows[activeIndex];
  const virtualizer = useVirtualizer({
    count: rows.length,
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
  const rowsWithActive = useRef(rows);
  useEffect(() => {
    if (activeIndex >= 0) rowsWithActive.current = rows;
  });

  // Follow the side panel when it steps to another item.
  const revealOpenRow = useEffectEvent((id: string) => {
    const index = orderedIds.indexOf(id);
    if (index < 0 || activeId === id) return;
    setActiveId(id);
    virtualizer.scrollToIndex(index, { align: 'auto' });
  });
  useEffect(() => {
    if (openId) revealOpenRow(openId);
  }, [openId]);

  const moveTo = (index: number, extend: boolean) => {
    const target = Math.max(0, Math.min(rows.length - 1, index));
    const row = rows[target];
    if (!row) return;
    if (extend) control.extendTo(activeRow, row);
    setActiveId(row.id);
    virtualizer.scrollToIndex(target, { align: 'auto' });
  };

  /** Without an active row, the keys go on between the rows where the last one was. */
  const place = () => (activeRow ? activeIndex : placeOf(activeId, rowsWithActive.current, rows));
  const placeBelow = () => (activeRow ? activeIndex + 1 : place());

  const focusRow = (index: number) => {
    scroller.current?.focus({ preventScroll: true });
    moveTo(index, false);
  };
  useImperativeHandle(ref, () => ({
    focusFirst: () => focusRow(0),
    focusNext: () => focusRow(placeBelow()),
  }));

  const cellOf = (id: string, columnId: string): HTMLElement => {
    const row = document.getElementById(`${idPrefix}${id}`);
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
    activate: setActiveId,
    focus: () => scroller.current?.focus({ preventScroll: true }),
    cellOf: (id, columnId) => cellOf(id, columnId || (columns[0]?.id ?? '')),
  });

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    const room = (scroller.current?.clientHeight ?? 0) - 2 * rowHeight;
    const moves: Record<string, number> = {
      ArrowDown: placeBelow(),
      ArrowUp: place() - 1,
      PageDown: pageEnd(heights, place(), 1, room),
      PageUp: pageEnd(heights, place(), -1, room),
      Home: 0,
      End: rows.length - 1,
    };
    if (event.key in moves && !event.altKey) {
      event.preventDefault();
      moveTo(moves[event.key]!, event.shiftKey);
    } else control.onKey(event, activeRow);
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
      aria-activedescendant={activeRow ? `${idPrefix}${activeRow.id}` : undefined}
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
          layout={layout}
          onLayoutChange={onLayoutChange}
          onReorder={onReorder}
          onHide={onHide}
          selectionState={allSelected ? 'all' : selectedVisible > 0 ? 'some' : 'none'}
          onToggleAll={() => onSelectionChange(allSelected ? new Set() : new Set(orderedIds))}
          end={headerEnd}
        />
        {rows.length === 0 ? (
          empty
        ) : (
          <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((virtualRow) => {
              const row = rows[virtualRow.index];
              if (!row) return null;
              return (
                <DataTableRow
                  key={row.id}
                  id={`${idPrefix}${row.id}`}
                  row={row}
                  columns={columns}
                  offset={virtualRow.start}
                  height={virtualRow.size}
                  active={row.id === activeId}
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
