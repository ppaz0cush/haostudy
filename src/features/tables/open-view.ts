import { transact, useEntities } from '@/data';
import { updateTableView, type Id, type TableFilter, type TableView } from '@/domain';
import { live, type Live } from '@/shared/lib/live';

/** What is stored of a table view, whether it is a record or a block on a page. */
export type TableViewState = Pick<
  TableView,
  'name' | 'filter' | 'columns' | 'layout' | 'practiceOrder'
>;

/** A table view on the screen. Whatever he changes in it is stored at once, for this one alone. */
export interface OpenTableView extends TableViewState {
  /** Null for a block on a page, which is no record. */
  id: Id | null;
  /** For popovers, which stay open for several changes: each of them has to start from what is there by then. */
  live: Live<TableViewState>;
  /** Changes with the same `mergeKey` right after each other are one step for undo. */
  change: (label: string, patch: Partial<TableViewState>, mergeKey?: string) => void;
}

/** The one that is a tab of a folder. */
export const openStored = (view: TableView): OpenTableView => ({
  ...view,
  live: live(useEntities, (state) => state.tableViews.get(view.id) ?? view),
  change: (label, patch, mergeKey) =>
    transact({ label, mergeKey: mergeKey && `${view.id}:${mergeKey}` }, (tx) =>
      updateTableView(tx, view.id, patch),
    ),
});

/** `part` is what he changes, so that changes of something else are a step of their own for undo. */
export const changeFilter = (
  view: OpenTableView,
  patch: Partial<TableFilter>,
  part = Object.keys(patch).join(),
): void =>
  view.change(
    'Change filter',
    { filter: { ...view.live.get().filter, ...patch } },
    `filter:${part}`,
  );

export const liveFilter = <K extends keyof TableFilter>(
  { live: view }: OpenTableView,
  key: K,
): Live<TableFilter[K]> => ({ get: () => view.get().filter[key], subscribe: view.subscribe });
