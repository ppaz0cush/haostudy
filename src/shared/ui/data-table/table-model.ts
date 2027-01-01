import type { ReactNode } from 'react';
import {
  orderColumns,
  shownLines,
  type ColorName,
  type Id,
  type TableLayout,
  type Tx,
} from '@/domain';
import type { MenuEntry, PopupAnchor } from '../menu-types';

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
  /** Leaves the value out on a card. Text that is empty is left out anyway. */
  isEmpty?: (row: T) => boolean;
  /** For a value that says nothing without the header, such as a count: a card repeats it. */
  needsHeader?: boolean;
  /** Opens an editor for the cell when it is clicked. */
  edit?: (row: T, anchor: HTMLElement) => void;
  /** Whether this row has something to edit there. A click opens the row if not. Missing when every row has. */
  canEdit?: (row: T) => boolean;
  /** The entry in the menu of the header that sets what new rows have here. */
  defaultEntry?: (anchor: PopupAnchor) => MenuEntry;
  /** What else can be done with the column, at the end of that menu. */
  menuEntries?: (anchor: PopupAnchor) => readonly MenuEntry[];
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
  /** All that there can be: a board has a column for each, also without a row. */
  groups: readonly GroupKey[];
  /** For links: a row can be in several groups, or in the one with the key `NO_GROUP`. */
  isLink?: boolean;
  /** What dragging a card from one column to another does. */
  move: (tx: Tx, ids: readonly Id[], from: string, to: string) => void;
}

/** The key of the group for rows without a link. */
export const NO_GROUP = 'none';

export type TableItem<T> =
  | { kind: 'group'; key: string; group: GroupKey; count: number; collapsed: boolean }
  | { kind: 'row'; key: string; row: T };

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

export interface ArrangedRows<T> {
  items: TableItem<T>[];
  /** Rows in display order without repeats; the side panel steps through these. */
  orderedIds: string[];
}

interface Group<T> {
  group: GroupKey;
  rows: T[];
}

function groupRows<T>(
  rows: readonly T[],
  { getGroups }: TableGrouping<T>,
  empty: readonly GroupKey[] = [],
): Group<T>[] {
  const groups = new Map<string, Group<T>>(empty.map((group) => [group.key, { group, rows: [] }]));
  for (const row of rows) {
    for (const group of getGroups(row)) {
      const existing = groups.get(group.key);
      if (existing) existing.rows.push(row);
      else groups.set(group.key, { group, rows: [row] });
    }
  }
  return [...groups.values()].toSorted(
    (a, b) => a.group.order - b.group.order || a.group.label.localeCompare(b.group.label),
  );
}

export interface CardColumn<T> {
  group: GroupKey;
  /** The keys are those that the same places have in a grouped table. */
  cards: { key: string; row: T }[];
}

export interface ArrangedCards<T> {
  columns: CardColumn<T>[];
  /** Column by column, without repeats. */
  orderedIds: string[];
}

/** The rows as cards. There can be many topics and pages, so those without a card come last. */
export function arrangeCards<T extends { id: string }>(
  rows: readonly T[],
  columns: readonly DataTableColumn<T>[],
  layout: TableLayout,
  grouping: TableGrouping<T>,
): ArrangedCards<T> {
  const all = groupRows(sortRows(rows, columns, layout.sorting), grouping, grouping.groups);
  const isAside = ({ rows: members }: Group<T>) => grouping.isLink && members.length === 0;
  const ordered = [...all.filter((group) => !isAside(group)), ...all.filter(isAside)];
  return {
    columns: ordered.map(({ group, rows: members }) => ({
      group,
      cards: members.map((row) => ({ key: `${group.key}:${row.id}`, row })),
    })),
    orderedIds: [...new Set(ordered.flatMap((column) => column.rows.map(({ id }) => id)))],
  };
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
  const items: TableItem<T>[] = [];
  const orderedIds = new Set<string>();
  for (const { group, rows: members } of groupRows(sorted, grouping)) {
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
