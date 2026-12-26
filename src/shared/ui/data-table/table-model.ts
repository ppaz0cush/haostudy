import type { ReactNode } from 'react';
import { shownLines, type ColorName, type TableLayout } from '@/domain';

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
  /** `key` tells the places of a row apart that is listed in several groups. */
  render: (row: T, key: string) => ReactNode;
  /** What the user has written there. The row is as high as its line breaks need; `render` shows them with `CELL_TEXT`. */
  text?: (row: T) => string;
  /** Ascending order. A column without it cannot be sorted. */
  compare?: (a: T, b: T) => number;
  /** The first click sorts descending, as expected for dates and counts. */
  descendingFirst?: boolean;
  /** Opens an editor for the cell when it is clicked. */
  edit?: (row: T, anchor: HTMLElement) => void;
}

export interface GroupKey {
  key: string;
  label: string;
  tone?: ColorName;
  /** Position among the groups; ties are ordered by label. */
  order: number;
}

export interface TableGrouping<T> {
  id: string;
  label: string;
  /** A row with several values, such as topics, is listed in each of its groups. */
  getGroups: (row: T) => readonly GroupKey[];
}

export type TableItem<T> =
  | { kind: 'group'; key: string; group: GroupKey; count: number; collapsed: boolean }
  | { kind: 'row'; key: string; row: T };

export const DEFAULT_TABLE_LAYOUT: TableLayout = {
  sorting: [],
  hiddenColumns: [],
  columnOrder: [],
  columnWidths: {},
  groupBy: null,
};

export function visibleColumns<T>(
  columns: readonly DataTableColumn<T>[],
  layout: TableLayout,
): DataTableColumn<T>[] {
  return orderColumns(columns, layout).filter(
    (column) => column.hideable === false || !layout.hiddenColumns.includes(column.id),
  );
}

/** Columns the saved order does not know (added in a later version) keep their default place. */
export function orderColumns<T>(
  columns: readonly DataTableColumn<T>[],
  { columnOrder }: Pick<TableLayout, 'columnOrder'>,
): DataTableColumn<T>[] {
  const known = columns
    .filter((column) => columnOrder.includes(column.id))
    .toSorted((a, b) => columnOrder.indexOf(a.id) - columnOrder.indexOf(b.id));
  return columns.map((column) => (columnOrder.includes(column.id) ? known.shift()! : column));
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

export interface ArrangedRows<T> {
  items: TableItem<T>[];
  /** Rows in display order without repeats; the side panel steps through these. */
  orderedIds: string[];
}

export function arrangeRows<T extends { id: string }>(
  rows: readonly T[],
  columns: readonly DataTableColumn<T>[],
  layout: TableLayout,
  groupings: readonly TableGrouping<T>[] = [],
  collapsed: ReadonlySet<string> = new Set(),
): ArrangedRows<T> {
  const sorted = sortRows(rows, columns, layout.sorting);
  const grouping = groupings.find((candidate) => candidate.id === layout.groupBy);
  if (!grouping) {
    return {
      items: sorted.map((row) => ({ kind: 'row', key: row.id, row })),
      orderedIds: sorted.map((row) => row.id),
    };
  }
  const groups = new Map<string, { group: GroupKey; rows: T[] }>();
  for (const row of sorted) {
    for (const group of grouping.getGroups(row)) {
      const existing = groups.get(group.key);
      if (existing) existing.rows.push(row);
      else groups.set(group.key, { group, rows: [row] });
    }
  }
  const items: TableItem<T>[] = [];
  const orderedIds = new Set<string>();
  const ordered = [...groups.values()].toSorted(
    (a, b) => a.group.order - b.group.order || a.group.label.localeCompare(b.group.label),
  );
  for (const { group, rows: members } of ordered) {
    const isCollapsed = collapsed.has(group.key);
    items.push({
      kind: 'group',
      key: `group:${group.key}`,
      group,
      count: members.length,
      collapsed: isCollapsed,
    });
    if (isCollapsed) continue;
    for (const row of members) {
      items.push({ kind: 'row', key: `${group.key}:${row.id}`, row });
      orderedIds.add(row.id);
    }
  }
  return { items, orderedIds: [...orderedIds] };
}

/** How many lines each item needs in these columns. */
export function linesOfItems<T>(
  items: readonly TableItem<T>[],
  columns: readonly DataTableColumn<T>[],
): number[] {
  const texts = columns.flatMap(({ text }) => text ?? []);
  return items.map((item) =>
    item.kind === 'group' ? 1 : Math.max(1, ...texts.map((text) => shownLines(text(item.row)))),
  );
}

/** The last item that fits into `room` when going on from `index`, but at least the next one. */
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

/** The row at an index, or the next one in the direction of `step`, or else in the other one. */
export function nearestRow<T>(items: readonly TableItem<T>[], index: number, step: 1 | -1): number {
  const start = Math.max(0, Math.min(items.length - 1, index));
  const find = (direction: 1 | -1) => {
    let target = start;
    while (items[target]?.kind === 'group') target += direction;
    return items[target] ? target : -1;
  };
  const target = find(step);
  return target >= 0 ? target : find(step === 1 ? -1 : 1);
}

/** Where an item that has disappeared would be: in front of what followed it `before` and still exists. */
export function placeOf<T>(
  key: string | null,
  before: readonly TableItem<T>[],
  items: readonly TableItem<T>[],
): number {
  const indexes = new Map(items.map((item, index) => [item.key, index]));
  const from = before.findIndex((item) => item.key === key);
  if (from < 0) return 0;
  const follower = before.slice(from + 1).find((item) => indexes.has(item.key));
  return follower ? indexes.get(follower.key)! : items.length;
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
