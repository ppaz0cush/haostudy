import { useMemo } from 'react';
import { useStore } from 'zustand';
import { COLLECTION_SCHEMAS } from '@/contract';
import { currentSchemaVersion, migrateRecord, transact, undoHandle, useEntities } from '@/data';
import {
  createSavedView,
  deleteSavedView,
  ensureFirstView,
  firstLayout,
  firstViewId,
  isSame,
  reorder,
  TABLES,
  updateSavedView,
  viewsOf,
  type Id,
  type SavedView,
  type TableLayout,
  type Tx,
  type ViewDraft,
} from '@/domain';
import { IS_WIKI } from '@/shared/config/space';
import { live, type Live } from '@/shared/lib/live';
import { createPersistedStore, inParts, type z } from '@/shared/lib/persisted-store';
import { toast } from '@/shared/ui/toast';

/** What every filter has. Boards cannot be archived. */
export interface AnyFilter {
  text: string;
  archived?: boolean;
}

interface WorkingView<F> {
  /** Null until the user has chosen one. Then it is the first one. */
  viewId: Id | null;
  filter: F;
  layout: TableLayout;
}

/** Keeps it in this browser. The layout is checked like that of a saved view, whatever the table is about. */
function rememberView<F>(
  name: string,
  initial: WorkingView<F>,
  checks: { [K in keyof F]-?: z.ZodType<F[K]> },
  options?: Parameters<typeof createPersistedStore>[2],
) {
  const { id, layout } = COLLECTION_SCHEMAS.savedViews.options[0].shape;
  const store = createPersistedStore<WorkingView<F>>(
    `table-${name}`,
    {
      viewId: id.nullable().catch(null),
      filter: inParts(checks as never, initial.filter as object) as never,
      layout: inParts<TableLayout>(layout.shape, initial.layout),
    },
    options,
  );
  return store;
}

/**
 * What the user currently sees in a table. It is kept across navigation and restarts, and is
 * independent of the saved view it started from until the user updates that view. Pass a `subpageId`
 * for a page, which has views of its own, and a `name` when the same kind of rows is shown in a second
 * place with its own filters.
 */
export function createTableViewStore<V extends SavedView>(
  scope: V['scope'],
  options: { subpageId?: Id; name?: string; layout?: Partial<TableLayout> } = {},
) {
  const { subpageId = null, layout } = options;
  const { name = subpageId ? `subpage-${subpageId}` : scope } = options;
  const initial: WorkingView<V['filter']> = {
    viewId: null,
    filter: TABLES[scope].filter,
    layout: { ...firstLayout(scope, subpageId), ...layout },
  };
  // It has the shape of a saved view, so what checks and upgrades those applies here as well.
  const saved = COLLECTION_SCHEMAS.savedViews.options.find(({ shape }) =>
    shape.scope.values.has(scope as never),
  )!.shape;
  const store = rememberView(name, initial, saved.filter.shape as never, {
    version: currentSchemaVersion(),
    migrate: (old, version) => migrateRecord('savedViews', old as object, version),
  });
  return { name, scope, subpageId, initial, store };
}

/** The same for a table that the server does not know: how it looks at first, and what is accepted as its filter. */
export function createOwnTableViewStore<F extends AnyFilter>(
  scope: SavedView['scope'],
  options: {
    /** Different from that of every other table, also in other workspaces: their code is loaded there as well. */
    name: string;
    subpageId?: Id;
    filter: F;
    checks: { [K in keyof F]-?: z.ZodType<F[K]> };
    layout: TableLayout;
  },
): TableViewStore<F> {
  const { subpageId = null, filter, checks, layout } = options;
  const name = subpageId ? `${options.name}-${subpageId}` : options.name;
  const initial: WorkingView<F> = { viewId: null, filter, layout };
  const store = rememberView(name, initial, checks);
  return { name, scope, subpageId, initial, store, hasOwnLook: true };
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
  hasOwnLook?: true;
};

export function useTableView<F extends AnyFilter>(source: TableViewStore<F>) {
  const { name, scope, subpageId, initial, store } = source;
  const { viewId, filter: storedFilter, layout } = useStore(store);
  // Filters saved by an earlier version may lack newer properties. It stays the same object, because tables only filter again when it changes.
  const filter = useMemo(
    (): F => ({ ...initial.filter, ...storedFilter }),
    [initial.filter, storedFilter],
  );
  const savedViews = useEntities((state) => state.savedViews);
  const saved = viewsOf(savedViews.values(), scope, subpageId).map(
    ({ id, name: viewName, filter: viewFilter, layout: viewLayout }) => ({
      id,
      name: viewName,
      filter: viewFilter as unknown as F,
      // As with filters: an earlier version may have saved it without what is new.
      layout: { ...initial.layout, ...viewLayout },
    }),
  );
  const firstId = firstViewId(scope, subpageId);
  const views =
    saved.length > 0
      ? saved
      : [{ id: firstId, name: 'All', filter: initial.filter, layout: initial.layout }];
  const active =
    views.find((view) => view.id === viewId) ??
    views.find((view) => view.id === firstId) ??
    views[0]!;
  const nameOf = (id: Id) => views.find((view) => view.id === id)?.name ?? '';

  /** Changes views. The first one is saved before that, if it is only shown so far. */
  const change = <T>(label: string, operation: (tx: Tx) => T): T =>
    transact({ label }, (tx) => {
      const { filter: firstFilter, layout: firstLook } = initial;
      const look = { filter: firstFilter, layout: firstLook } as unknown as SavedView;
      ensureFirstView(tx, scope, subpageId, source.hasOwnLook && look);
      return operation(tx);
    });
  const show = (view: Pick<(typeof views)[number], 'id' | 'filter' | 'layout'>) =>
    store.setState({ viewId: view.id, filter: view.filter, layout: view.layout });

  return {
    /** For popovers, which use it to call this hook themselves. */
    source,
    scope,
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
    activeViewId: active.id,
    isModified:
      !isSame(filter, { ...initial.filter, ...active.filter }) || !isSame(layout, active.layout),
    selectView: (id: Id) => {
      const view = views.find((candidate) => candidate.id === id);
      if (view) show(view);
    },
    saveAs: (viewName: string) => {
      const draft = { scope, subpageIds: subpageId ? [subpageId] : [], name: viewName };
      const view = change(`Save view “${viewName}”`, (tx) =>
        createSavedView(tx, { ...draft, filter, layout } as unknown as ViewDraft),
      );
      store.setState({ viewId: view.id });
    },
    updateView: () => {
      change('Update view', (tx) =>
        updateSavedView(tx, active.id, { filter, layout } as unknown as Pick<SavedView, 'filter'>),
      );
      toast({
        title: `Updated “${active.name}”`,
        action: { label: 'Undo', onClick: undoHandle() },
      });
    },
    renameView: (id: Id, viewName: string) =>
      change('Rename view', (tx) => updateSavedView(tx, id, { name: viewName })),
    /** Puts a view right behind another one, or in front of all. */
    moveView: (id: Id, behindId: Id | null) => {
      const ids = views.map((view) => view.id).filter((other) => other !== id);
      ids.splice(behindId ? ids.indexOf(behindId) + 1 : 0, 0, id);
      transact({ label: 'Reorder views' }, (tx) => reorder(tx, 'savedViews', ids));
    },
    /** A page always has one. */
    canDelete: views.length > 1,
    deleteView: (id: Id) => {
      const place = views.findIndex((view) => view.id === id);
      const next = views[place - 1] ?? views[place + 1];
      if (!next) return;
      const title = `Deleted view “${nameOf(id)}”`;
      transact({ label: 'Delete view' }, (tx) => deleteSavedView(tx, id));
      if (id === active.id) show(next);
      toast({
        title,
        description: IS_WIKI ? undefined : 'It is in the trash.',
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
