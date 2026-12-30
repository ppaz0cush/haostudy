import type { Id, SavedView, SubpageScope, TableLayout } from './entities';
import { EMPTY_BOARD_FILTER, EMPTY_CONCEPT_FILTER, EMPTY_QUESTION_FILTER } from './queries';

interface Table {
  /** In the order in which they stand before anybody moves them. The first one is always shown. */
  columns: readonly string[];
  /** Those of them by which nothing can be sorted. */
  unsorted: readonly string[];
  groupings: readonly string[];
  /** What every filter is before anybody chooses something. */
  filter: SavedView['filter'];
  sorting: TableLayout['sorting'];
  hiddenColumns: readonly string[];
  hiddenOnSubpages: readonly string[];
}

const DATES = ['updated', 'created'];

/**
 * What the three tables of the app can show, and how each looks before the user changes it. The features draw them, and a
 * test compares: the server has to know which views the app can show.
 */
export const TABLES: Readonly<Record<SubpageScope, Table>> = {
  concepts: {
    columns: [
      'title',
      'topics',
      'subpages',
      'status',
      'priority',
      'description',
      'connections',
      'questions',
      'boards',
      ...DATES,
    ],
    unsorted: ['description'],
    groupings: ['topic', 'subpage', 'status', 'priority'],
    filter: EMPTY_CONCEPT_FILTER,
    // Not by modification date: rows would jump away while their properties are edited.
    sorting: [{ id: 'title', desc: false }],
    hiddenColumns: ['description', 'created'],
    hiddenOnSubpages: ['description', 'subpages', 'created'],
  },
  questions: {
    columns: [
      'title',
      'topics',
      'subpages',
      'concepts',
      'status',
      'priority',
      'confidence',
      'note',
      'reviewed',
      'reviews',
      ...DATES,
    ],
    unsorted: ['concepts', 'note'],
    groupings: ['topic', 'subpage', 'status', 'confidence', 'priority'],
    filter: EMPTY_QUESTION_FILTER,
    sorting: [{ id: 'created', desc: true }],
    hiddenColumns: ['concepts', 'reviews', 'updated'],
    hiddenOnSubpages: ['subpages', 'concepts', 'reviews', 'updated'],
  },
  boards: {
    columns: ['name', 'description', 'topics', 'subpages', 'priority', 'concepts', ...DATES],
    unsorted: ['description', 'topics'],
    groupings: ['topic', 'subpage', 'priority'],
    filter: EMPTY_BOARD_FILTER,
    sorting: [{ id: 'updated', desc: true }],
    hiddenColumns: [],
    hiddenOnSubpages: ['subpages'],
  },
};

export const sortableColumns = (scope: SubpageScope): string[] =>
  TABLES[scope].columns.filter((id) => !TABLES[scope].unsorted.includes(id));

/** How a table looks on its main page, or on a subpage, before the user changes it. */
export function firstLayout(scope: SubpageScope, subpageId: Id | null): TableLayout {
  const { sorting, hiddenColumns, hiddenOnSubpages } = TABLES[scope];
  return {
    display: 'table',
    sorting: [...sorting],
    hiddenColumns: [...(subpageId ? hiddenOnSubpages : hiddenColumns)],
    columnOrder: [],
    columnWidths: {},
    groupBy: null,
  };
}

/** What the columns of a board stand for. A board needs something, also when the rows of the table are not grouped. */
export function boardGrouping(scope: SubpageScope, { groupBy }: Pick<TableLayout, 'groupBy'>) {
  const { groupings } = TABLES[scope];
  if (groupBy && groupings.includes(groupBy)) return groupBy;
  return groupings.includes('status') ? 'status' : 'priority';
}

/** Columns the saved order does not know (added in a later version) keep their default place. */
export function orderColumns<C extends { id: string }>(
  columns: readonly C[],
  { columnOrder }: Pick<TableLayout, 'columnOrder'>,
): C[] {
  const known = columns
    .filter((column) => columnOrder.includes(column.id))
    .toSorted((a, b) => columnOrder.indexOf(a.id) - columnOrder.indexOf(b.id));
  return columns.map((column) => (columnOrder.includes(column.id) ? known.shift()! : column));
}

/** The columns that a view shows, from left to right. */
export function shownColumns(scope: SubpageScope, layout: TableLayout): string[] {
  const { columns } = TABLES[scope];
  return orderColumns(
    columns.map((id) => ({ id })),
    layout,
  ).flatMap(({ id }) => (id === columns[0] || !layout.hiddenColumns.includes(id) ? [id] : []));
}

/** The layout that shows these columns in this order. */
export function withColumns(
  scope: SubpageScope,
  layout: TableLayout,
  shown: readonly string[],
): TableLayout {
  const { columns } = TABLES[scope];
  const first = columns.slice(0, 1).filter((id) => !shown.includes(id));
  const hidden = columns.filter((id) => !shown.includes(id) && !first.includes(id));
  return { ...layout, columnOrder: [...first, ...shown, ...hidden], hiddenColumns: hidden };
}
