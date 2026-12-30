import {
  BOARD_FIELDS,
  CONCEPT_FIELDS,
  firstLayout,
  isSame,
  QUESTION_FIELDS,
  rulesIn,
  shownColumns,
  sortableColumns,
  SUBPAGE_SCOPES,
  TABLES,
  withColumns,
  type SavedView,
  type SubpageScope,
  type TableLayout,
} from '@/domain';
import { ApiError } from '../http/errors';
import type { ViewChange } from './schema';

/** What the conditions of each table can ask for. */
const FIELDS: Record<SubpageScope, readonly string[]> = {
  concepts: CONCEPT_FIELDS,
  questions: QUESTION_FIELDS,
  boards: BOARD_FIELDS,
};

/** Every filter of every table, when it says nothing. */
const NOTHING = Object.assign({}, ...Object.values(TABLES).map(({ filter }) => filter)) as object;

type Table = Pick<SavedView, 'scope' | 'subpageIds' | 'filter' | 'layout'>;

/** What the table of a view shows after a change. What the app could not show is refused. */
export function changeTable(
  view: Table,
  change: Omit<ViewChange, 'name' | 'order'>,
): Pick<Table, 'filter' | 'layout'> {
  const { scope } = view;
  const table = TABLES[scope];
  const require = (field: string, names: readonly string[], known: readonly string[]) => {
    const wrong = names.find((name) => !known.includes(name));
    if (wrong === undefined) return;
    throw new ApiError(
      'bad_request',
      `body.${field}: "${wrong}" is not possible for ${scope}. Possible are ${known.join(', ')}`,
    );
  };

  const filter = Object.entries(change.filter ?? {}).filter(([name, value]) => {
    if (name in table.filter) return true;
    // Some programs send every filter that there is. One that says nothing does no harm.
    if (isSame(value, NOTHING[name as keyof object])) return false;
    const scopes = SUBPAGE_SCOPES.filter((one) => name in TABLES[one].filter);
    throw new ApiError('bad_request', `body.filter.${name}: only for ${scopes.join(' and ')}`);
  });
  require('filter.advanced', rulesIn(change.filter?.advanced).map(({ field }) => field), FIELDS[
    scope
  ]);
  require('columns', change.columns ?? [], table.columns);
  require('sorting', (change.sorting ?? []).map(({ column }) => column), sortableColumns(scope));
  require('groupBy', change.groupBy ? [change.groupBy] : [], table.groupings);

  return {
    filter: change.filter
      ? { ...table.filter, ...view.filter, ...Object.fromEntries(filter) }
      : view.filter,
    layout: changeLayout(view, change),
  };
}

function changeLayout(
  { scope, subpageIds, layout }: Table,
  {
    display,
    columns,
    sorting,
    groupBy,
  }: Pick<ViewChange, 'display' | 'columns' | 'sorting' | 'groupBy'>,
): TableLayout {
  const { hiddenColumns, columnOrder } = firstLayout(scope, subpageIds[0] ?? null);
  let next = layout;
  if (columns?.length === 0) next = { ...next, hiddenColumns, columnOrder };
  else if (columns && !isSame(columns, shownColumns(scope, layout))) {
    next = withColumns(scope, next, [...new Set(columns)]);
  }
  if (sorting)
    next = { ...next, sorting: sorting.map(({ column: id, descending: desc }) => ({ id, desc })) };
  if (display) next = { ...next, display };
  if (groupBy !== undefined) next = { ...next, groupBy };
  return next;
}
