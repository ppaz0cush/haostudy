import type { ConceptView, Id, QuestionView, SavedView } from '../entities';
import { createId, nowIso } from '../ids';
import type { Tx } from '../transaction';
import { lastPlace } from './ordering';

type Draft<V extends SavedView> = Pick<V, 'scope' | 'name' | 'filter' | 'layout'> &
  Partial<Pick<V, 'subpageIds'>>;

export function createSavedView(
  tx: Tx,
  draft: Draft<ConceptView> | Draft<QuestionView>,
): SavedView {
  const now = nowIso();
  const view: SavedView = {
    subpageIds: [],
    ...draft,
    id: createId('viw'),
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
