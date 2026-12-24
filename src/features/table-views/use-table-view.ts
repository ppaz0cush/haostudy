import { useStore } from 'zustand';
import { transact, undoHandle, useEntities } from '@/data';
import {
  createSavedView,
  deleteSavedView,
  updateSavedView,
  type Id,
  type SavedView,
  type TableLayout,
} from '@/domain';
import { createPersistedStore } from '@/shared/lib/persisted-store';
import { DEFAULT_TABLE_LAYOUT } from '@/shared/ui/data-table';
import { toast } from '@/shared/ui/toast';

interface WorkingView<F> {
  /** Null is the built-in view that shows everything. */
  viewId: Id | null;
  filter: F;
  layout: TableLayout;
}

/**
 * What the user currently sees in a table. It is kept across navigation and restarts, and is
 * independent of the saved view it started from until the user updates that view.
 */
export function createTableViewStore<V extends SavedView>(
  scope: V['scope'],
  filter: V['filter'],
  layout: Partial<TableLayout> = {},
) {
  const initial: WorkingView<V['filter']> = {
    viewId: null,
    filter,
    layout: { ...DEFAULT_TABLE_LAYOUT, ...layout },
  };
  return { scope, initial, store: createPersistedStore(`table-${scope}`, initial) };
}

type TableViewStore<F> = {
  scope: SavedView['scope'];
  initial: WorkingView<F>;
  store: ReturnType<typeof createPersistedStore<WorkingView<F>>>;
};

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function useTableView<F extends { archived: boolean }>({
  scope,
  initial,
  store,
}: TableViewStore<F>) {
  const { viewId, filter: storedFilter, layout } = useStore(store);
  // Filters saved by an earlier version may lack newer properties.
  const filter: F = { ...initial.filter, ...storedFilter };
  const savedViews = useEntities((state) => state.savedViews);
  const views = [...savedViews.values()]
    .filter((view) => view.scope === scope)
    .toSorted((a, b) => a.order - b.order)
    .map((view) => ({ ...view, filter: view.filter as unknown as F }));
  const active = views.find((view) => view.id === viewId);
  const reference = active ?? initial;
  const nameOf = (id: Id) => views.find((view) => view.id === id)?.name ?? '';

  return {
    filter,
    layout,
    setFilter: (patch: Partial<F>) => store.setState({ filter: { ...filter, ...patch } }),
    setLayout: (patch: Partial<TableLayout>) =>
      store.setState((state) => ({ layout: { ...state.layout, ...patch } })),
    clearFilter: () => store.setState({ filter: initial.filter }),
    isFiltered: !isSame(filter, { ...initial.filter, archived: filter.archived }),
    views,
    activeViewId: active?.id ?? null,
    isModified:
      !isSame(filter, { ...initial.filter, ...reference.filter }) ||
      !isSame(layout, reference.layout),
    selectView: (id: Id | null) => {
      const view = views.find((candidate) => candidate.id === id) ?? initial;
      store.setState({ viewId: id, filter: view.filter, layout: view.layout });
    },
    saveAs: (name: string) => {
      const view = transact({ label: `Save view “${name}”` }, (tx) =>
        createSavedView(tx, { scope, name, filter, layout } as unknown as Parameters<
          typeof createSavedView
        >[1]),
      );
      store.setState({ viewId: view.id });
    },
    updateView: () => {
      if (!active) return;
      transact({ label: 'Update view' }, (tx) =>
        updateSavedView(tx, active.id, { filter, layout } as unknown as Pick<SavedView, 'filter'>),
      );
      toast({
        title: `Updated “${active.name}”`,
        action: { label: 'Undo', onClick: undoHandle() },
      });
    },
    renameView: (id: Id, name: string) =>
      transact({ label: 'Rename view' }, (tx) => updateSavedView(tx, id, { name })),
    deleteView: (id: Id) => {
      const name = nameOf(id);
      transact({ label: 'Delete view' }, (tx) => deleteSavedView(tx, id));
      toast({ title: `Deleted view “${name}”`, action: { label: 'Undo', onClick: undoHandle() } });
    },
  };
}

export type TableView<F> = Omit<
  ReturnType<typeof useTableView<{ archived: boolean }>>,
  'filter' | 'setFilter'
> & {
  filter: F;
  setFilter: (patch: Partial<F>) => void;
};
