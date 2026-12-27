import type { BoardView, ConceptView, Id, QuestionView, SavedView } from '../entities';
import { createId, nowIso } from '../ids';
import type { Tx } from '../transaction';
import { lastPlace } from './ordering';

type Draft<V extends SavedView> = Pick<V, 'scope' | 'name' | 'filter' | 'layout'> &
  Partial<Pick<V, 'subpageIds'>>;

type ViewDraft = Draft<ConceptView> | Draft<QuestionView> | Draft<BoardView>;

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
