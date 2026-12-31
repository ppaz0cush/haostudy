import type { BoardView, ConceptView, Id, QuestionView, SavedView } from '../entities';
import { createId, nowIso } from '../ids';
import { firstLayout, TABLES } from '../tables';
import type { Tx } from '../transaction';
import { lastPlace } from './ordering';

type Draft<V extends SavedView> = Pick<V, 'scope' | 'name' | 'filter' | 'layout'> &
  Partial<Pick<V, 'subpageIds'>>;

export type ViewDraft = Draft<ConceptView> | Draft<QuestionView> | Draft<BoardView>;

/**
 * The first view of a page, which shows everything on it. It has the same id everywhere, so two computers that save it at the
 * same time share one. As long as a page has no saved views, the app shows it without one.
 */
export const firstViewId = (scope: SavedView['scope'], subpageId: Id | null): Id =>
  `viw_all_${subpageId ?? scope}`;

/** Those of a page, or of a main page (null), in their order. */
export const viewsOf = (
  views: Iterable<SavedView>,
  scope: SavedView['scope'],
  subpageId: Id | null,
): SavedView[] =>
  [...views]
    .filter(
      (view) =>
        view.scope === scope &&
        (subpageId ? view.subpageIds.includes(subpageId) : view.subpageIds.length === 0),
    )
    .toSorted((a, b) => a.order - b.order);

export function createSavedView(tx: Tx, draft: ViewDraft, id: Id = createId('viw')): SavedView {
  const now = nowIso();
  const view: SavedView = {
    subpageIds: [],
    ...draft,
    id,
    order: lastPlace(tx.list('savedViews')),
    createdAt: now,
    updatedAt: now,
  };
  tx.put('savedViews', view);
  return view;
}

/** One that shows everything there is on its page. */
export const plainView = (
  scope: SavedView['scope'],
  subpageId: Id | null,
  name: string,
): ViewDraft =>
  ({
    scope,
    name,
    subpageIds: subpageId ? [subpageId] : [],
    filter: TABLES[scope].filter,
    layout: firstLayout(scope, subpageId),
  }) as ViewDraft;

/** Saves the first view of a page that only shows it so far, and says which. Whatever changes the views of a page needs it before that. */
export const ensureFirstView = (
  tx: Tx,
  scope: SavedView['scope'],
  subpageId: Id | null,
  /** How it looks, where the table is none of those that are known here. */
  look?: Pick<SavedView, 'filter' | 'layout'>,
): SavedView | undefined =>
  viewsOf(tx.list('savedViews'), scope, subpageId).length === 0
    ? createSavedView(
        tx,
        { ...plainView(scope, subpageId, 'All'), ...look } as ViewDraft,
        firstViewId(scope, subpageId),
      )
    : undefined;

export function updateSavedView(
  tx: Tx,
  id: Id,
  patch: Partial<Pick<SavedView, 'name' | 'filter' | 'layout' | 'order'>>,
): void {
  tx.update('savedViews', id, { ...patch, updatedAt: nowIso() } as Partial<SavedView>);
}

export function deleteSavedView(tx: Tx, id: Id): void {
  tx.remove('savedViews', id);
}
