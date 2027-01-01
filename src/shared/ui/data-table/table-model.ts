import type { ReactNode } from 'react';
import { shownLines } from '@/domain';
import type { MenuEntry, PopupAnchor } from '../menu-types';

/** How a table is presented, independent of what it filters. */
export interface TableLayout {
  sorting: { id: string; desc: boolean }[];
  hiddenColumns: string[];
  columnOrder: string[];
  columnWidths: Record<string, number>;
}

/** Columns that the saved order does not know keep their default place. */
function orderColumns<C extends { id: string }>(
  columns: readonly C[],
  { columnOrder }: Pick<TableLayout, 'columnOrder'>,
): C[] {
  const known = columns
    .filter((column) => columnOrder.includes(column.id))
    .toSorted((a, b) => columnOrder.indexOf(a.id) - columnOrder.indexOf(b.id));
  return columns.map((column) => (columnOrder.includes(column.id) ? known.shift()! : column));
}

export interface DataTableColumn<T> {
  id: string;
  header: string;
  width: number;
  minWidth?: number;
  /** Growing columns share the width that is left over, until the user chooses a width for them. */
  grow?: boolean;
  align?: 'end';
  /** Set to false for the column that identifies the row. */
  hideable?: boolean;
  render: (row: T) => ReactNode;
  /** What the user has written there. The row is as high as its line breaks need; `render` shows them with `CELL_TEXT`. */
  text?: (row: T) => string;
  /** Ascending order. A column without it cannot be sorted. */
  compare?: (a: T, b: T) => number;
  /** The first click sorts descending, as expected for dates and counts. */
  descendingFirst?: boolean;
  /** Opens an editor for the cell when it is clicked. */
  edit?: (row: T, anchor: HTMLElement) => void;
  /** Whether this row has something to edit there. A click opens the row if not. Missing when every row has. */
  canEdit?: (row: T) => boolean;
  /** The entry in the menu of the header that sets what new rows have here. */
  defaultEntry?: (anchor: PopupAnchor) => MenuEntry;
  /** What else can be done with the column, at the end of that menu. */
  menuEntries?: (anchor: PopupAnchor) => readonly MenuEntry[];
}

/** The columns that are shown, in their order. */
export function visibleColumns<T>(
  columns: readonly DataTableColumn<T>[],
  layout: TableLayout,
): DataTableColumn<T>[] {
  return orderColumns(columns, layout).filter(
    (column) => column.hideable === false || !layout.hiddenColumns.includes(column.id),
  );
}

export function sortRows<T>(
  rows: readonly T[],
  columns: readonly DataTableColumn<T>[],
  sorting: TableLayout['sorting'],
): T[] {
  const comparers = sorting.flatMap(({ id, desc }) => {
    const compare = columns.find((column) => column.id === id)?.compare;
    return compare ? [desc ? (a: T, b: T) => compare(b, a) : compare] : [];
  });
  if (comparers.length === 0) return [...rows];
  return rows.toSorted((a, b) => {
    for (const compare of comparers) {
      const result = compare(a, b);
      if (result !== 0) return result;
    }
    return 0;
  });
}

/** How many lines each row needs in these columns. */
export function linesOfRows<T>(
  rows: readonly T[],
  columns: readonly DataTableColumn<T>[],
): number[] {
  const texts = columns.flatMap(({ text }) => text ?? []);
  return rows.map((row) => Math.max(1, ...texts.map((text) => shownLines(text(row)))));
}

/** The last row that fits into `room` when going on from `index`, but at least the next one. */
export function pageEnd(
  heights: readonly number[],
  index: number,
  step: 1 | -1,
  room: number,
): number {
  let end = index + step;
  let left = room - (heights[end] ?? 0);
  while (heights[end + step] !== undefined && left >= heights[end + step]!) {
    end += step;
    left -= heights[end]!;
  }
  return end;
}

/** Where a row that has disappeared would be: in front of what followed it `before` and still exists. */
export function placeOf<T extends { id: string }>(
  id: string | null,
  before: readonly T[],
  rows: readonly T[],
): number {
  const indexes = new Map(rows.map((row, index) => [row.id, index]));
  const from = before.findIndex((row) => row.id === id);
  if (from < 0) return 0;
  const follower = before.slice(from + 1).find((row) => indexes.has(row.id));
  return follower ? indexes.get(follower.id)! : rows.length;
}

/** Click cycles one column through its two directions and off; `additive` keeps other columns. */
export function toggleSort(
  sorting: TableLayout['sorting'],
  column: Pick<DataTableColumn<never>, 'id' | 'descendingFirst'>,
  additive: boolean,
): TableLayout['sorting'] {
  const first = Boolean(column.descendingFirst);
  const current = sorting.find((entry) => entry.id === column.id);
  const next =
    current === undefined
      ? { id: column.id, desc: first }
      : current.desc === first
        ? { id: column.id, desc: !first }
        : null;
  if (!additive) return next ? [next] : [];
  if (!current) return next ? [...sorting, next] : [...sorting];
  return sorting.flatMap((entry) => (entry.id === column.id ? (next ? [next] : []) : [entry]));
}

/** The order after one column was dropped in front of another one, or behind it. */
export function placeColumn<T>(
  columns: readonly DataTableColumn<T>[],
  layout: TableLayout,
  id: string,
  target: { id: string; isBehind: boolean },
): string[] {
  const order = orderColumns(columns, layout).flatMap((column) =>
    column.id === id ? [] : [column.id],
  );
  return order.toSpliced(order.indexOf(target.id) + (target.isBehind ? 1 : 0), 0, id);
}

export function moveColumn<T>(
  columns: readonly DataTableColumn<T>[],
  layout: TableLayout,
  id: string,
  offset: -1 | 1,
): string[] {
  const visible = visibleColumns(columns, layout).map((column) => column.id);
  const neighbor = visible[visible.indexOf(id) + offset];
  const order = orderColumns(columns, layout).map((column) => column.id);
  if (!neighbor) return order;
  const without = order.filter((columnId) => columnId !== id);
  without.splice(without.indexOf(neighbor) + (offset === 1 ? 1 : 0), 0, id);
  return without;
}
