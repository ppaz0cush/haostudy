import type { Id, TableView } from '../entities';
import { createId, nowIso } from '../ids';
import { EMPTY_TABLE_FILTER } from '../queries/table-filter';
import { FIRST_COLUMNS, FIRST_LAYOUT } from '../starting-records';
import type { Tx } from '../transaction';
import { lastPlace, reorder } from './ordering';

/** What can be changed of one. `moveTableView` puts it into another folder. */
export type TableViewPatch = Partial<
  Pick<TableView, 'name' | 'filter' | 'columns' | 'layout' | 'defaults' | 'practiceOrder' | 'order'>
>;

/** Those of a folder, in the order of their tabs. */
export const tableViewsIn = (views: Iterable<TableView>, folderId: Id): TableView[] =>
  [...views]
    .filter((view) => view.folderId === folderId)
    .toSorted((a, b) => a.order - b.order || a.name.localeCompare(b.name));

/** Shows every concept as long as it has no filter. Null when there is no such folder. */
export function createTableView(
  tx: Tx,
  { folderId, name, ...draft }: Pick<TableView, 'folderId' | 'name'> & TableViewPatch,
): TableView | null {
  if (!tx.get('folders', folderId)) return null;
  const now = nowIso();
  const view: TableView = {
    filter: EMPTY_TABLE_FILTER,
    columns: FIRST_COLUMNS,
    layout: FIRST_LAYOUT,
    defaults: {},
    practiceOrder: 'random',
    order: lastPlace(tableViewsIn(tx.list('tableViews'), folderId)),
    ...draft,
    id: createId('tbv'),
    folderId,
    name: name.trim(),
    createdAt: now,
    updatedAt: now,
  };
  tx.put('tableViews', view);
  return view;
}

/** Right behind the original. */
export function duplicateTableView(tx: Tx, id: Id, name: string): TableView | null {
  const original = tx.get('tableViews', id);
  if (!original) return null;
  const { folderId, filter, columns, layout, defaults, practiceOrder } = original;
  const same = { folderId, filter, columns, layout, defaults, practiceOrder };
  const copy = createTableView(tx, { ...same, name });
  if (!copy) return null;
  const others = tableViewsIn(tx.list('tableViews'), folderId).filter((it) => it.id !== copy.id);
  const ids = others.map((view) => view.id);
  ids.splice(ids.indexOf(id) + 1, 0, copy.id);
  reorder(tx, 'tableViews', ids);
  return copy;
}

export function updateTableView(tx: Tx, id: Id, patch: TableViewPatch): void {
  tx.update('tableViews', id, { ...patch, updatedAt: nowIso() });
}

/** Puts it behind the others there. False when there is no such folder. */
export function moveTableView(tx: Tx, id: Id, folderId: Id): boolean {
  const view = tx.get('tableViews', id);
  if (!view || !tx.get('folders', folderId)) return false;
  if (view.folderId === folderId) return true;
  const order = lastPlace(tableViewsIn(tx.list('tableViews'), folderId));
  tx.update('tableViews', id, { folderId, order, updatedAt: nowIso() });
  return true;
}

export function deleteTableView(tx: Tx, id: Id): void {
  tx.remove('tableViews', id);
}
