import { useStore } from 'zustand';
import { COLLECTION_SCHEMAS } from '@/contract';
import { currentSchemaVersion, migrateRecord, transact, undoHandle, useEntities } from '@/data';
import {
  createSavedView,
  deleteSavedView,
  reorder,
  updateSavedView,
  type Id,
  type SavedView,
  type TableLayout,
} from '@/domain';
import { live, type Live } from '@/shared/lib/live';
import { createPersistedStore, inParts } from '@/shared/lib/persisted-store';
import { DEFAULT_TABLE_LAYOUT } from '@/shared/ui/data-table';
import { toast } from '@/shared/ui/toast';

/** What every filter has. Boards cannot be archived. */
export interface AnyFilter {
  text: string;
  archived?: boolean;
}

interface WorkingView<F> {
  /** Null is the built-in view that shows everything. */
  viewId: Id | null;
  filter: F;
  layout: TableLayout;
}

/**
 * What the user currently sees in a table. It is kept across navigation and restarts, and is
 * independent of the saved view it started from until the user updates that view. Pass a `name`
 * when the same kind of rows is shown in a second place with its own filters, and a `subpageId` when that has views of its own.
 */
export function createTableViewStore<V extends SavedView>(
  scope: V['scope'],
  filter: V['filter'],
  layout: Partial<TableLayout> = {},
  name: string = scope,
  subpageId: Id | null = null,
) {
  const initial: WorkingView<V['filter']> = {
    viewId: null,
    filter,
    layout: { ...DEFAULT_TABLE_LAYOUT, ...layout },
  };
  // It has the shape of a saved view, so what checks and upgrades those applies here as well.
  const saved = COLLECTION_SCHEMAS.savedViews.options.find(({ shape }) =>
    shape.scope.values.has(scope as never),
  )!.shape;
  const store = createPersistedStore<WorkingView<V['filter']>>(
    `table-${name}`,
    {
      viewId: saved.id.nullable().catch(null),
      filter: inParts(saved.filter.shape as never, initial.filter),
      layout: inParts<TableLayout>(saved.layout.shape, initial.layout),
    },
    {
      version: currentSchemaVersion(),
      migrate: (old, version) => migrateRecord('savedViews', old as object, version),
    },
  );
  return { name, scope, subpageId, initial, store };
}

/** One for each page that the user has made, so that each remembers its own filters. */
export function storeForEach<S>(create: (subpageId: Id) => S): (subpageId: Id) => S {
  const stores = new Map<Id, S>();
  return (subpageId) => {
    const store = stores.get(subpageId) ?? create(subpageId);
    stores.set(subpageId, store);
    return store;
  };
}

export type TableViewStore<F> = {
  name: string;
  scope: SavedView['scope'];
  /** The page whose views these are. Null for the main page. */
  subpageId: Id | null;
  initial: WorkingView<F>;
  store: ReturnType<typeof createPersistedStore<WorkingView<F>>>;
};

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function useTableView<F extends AnyFilter>(source: TableViewStore<F>) {
  const { name, scope, subpageId, initial, store } = source;
  const { viewId, filter: storedFilter, layout } = useStore(store);
  // Filters saved by an earlier version may lack newer properties.
  const filter: F = { ...initial.filter, ...storedFilter };
  const savedViews = useEntities((state) => state.savedViews);
  const views = [...savedViews.values()]
    .filter(
      (view) =>
        view.scope === scope &&
        (subpageId ? view.subpageIds.includes(subpageId) : view.subpageIds.length === 0),
    )
    .toSorted((a, b) => a.order - b.order)
    .map((view) => ({ ...view, filter: view.filter as unknown as F }));
  const active = views.find((view) => view.id === viewId);
  const reference = active ?? initial;
  const nameOf = (id: Id) => views.find((view) => view.id === id)?.name ?? '';

  return {
    /** For popovers, which use it to call this hook themselves. */
    source,
    name,
    filter,
    layout,
    /** For popovers, which stay open while the values change. */
    liveFilter: <K extends keyof F>(key: K) =>
      live(store, (state) => state.filter[key] ?? initial.filter[key]),
    liveLayout: live(store, (state) => state.layout),
    /** A popover stays open for several changes, so each one starts from what is there by then. */
    setFilter: (patch: Partial<F>) =>
      store.setState((state) => ({ filter: { ...initial.filter, ...state.filter, ...patch } })),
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
    saveAs: (viewName: string) => {
      const subpageIds = subpageId ? [subpageId] : [];
      const view = transact({ label: `Save view “${viewName}”` }, (tx) =>
        createSavedView(tx, {
          scope,
          name: viewName,
          filter,
          layout,
          subpageIds,
        } as unknown as Parameters<typeof createSavedView>[1]),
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
    renameView: (id: Id, viewName: string) =>
      transact({ label: 'Rename view' }, (tx) => updateSavedView(tx, id, { name: viewName })),
    /** Puts a view right behind another one, or in front of all. */
    moveView: (id: Id, behindId: Id | null) => {
      const ids = views.map((view) => view.id).filter((other) => other !== id);
      ids.splice(behindId ? ids.indexOf(behindId) + 1 : 0, 0, id);
      transact({ label: 'Reorder views' }, (tx) => reorder(tx, 'savedViews', ids));
    },
    deleteView: (id: Id) => {
      const title = `Deleted view “${nameOf(id)}”`;
      transact({ label: 'Delete view' }, (tx) => deleteSavedView(tx, id));
      toast({
        title,
        description: 'It is in the trash.',
        action: { label: 'Undo', onClick: undoHandle() },
      });
    },
  };
}

export type TableView<F> = Omit<
  ReturnType<typeof useTableView<AnyFilter>>,
  'filter' | 'setFilter' | 'liveFilter'
> & {
  filter: F;
  setFilter: (patch: Partial<F>) => void;
  liveFilter: <K extends keyof F>(key: K) => Live<F[K]>;
};
