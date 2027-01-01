import type { ReactNode } from 'react';
import { shownLines } from '@/domain';
import type { MenuEntry, PopupAnchor } from '../menu-types';

/** How a table is presented, apart from its columns. */
export interface TableLayout {
  readonly sorting: readonly { readonly id: string; readonly desc: boolean }[];
  /** Only those that the user has chosen. */
  readonly columnWidths: Readonly<Record<string, number>>;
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
  /** What else can be done with the column, at the end of that menu. */
  menuEntries?: (anchor: PopupAnchor) => readonly MenuEntry[];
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
