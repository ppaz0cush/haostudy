import { SUBPAGE_SCOPES, type Id, type Subpage, type SubpageScope } from '../entities';
import { createId, nowIso } from '../ids';
import type { Tx } from '../transaction';
import { lastPlace } from './ordering';

type Place = Pick<Subpage, 'scope' | 'parentId'>;

/** Those in the same place, in their order. */
export const subpagesIn = (subpages: Iterable<Subpage>, { scope, parentId }: Place): Subpage[] =>
  [...subpages]
    .filter((subpage) => subpage.scope === scope && subpage.parentId === parentId)
    .toSorted((a, b) => a.order - b.order || a.name.localeCompare(b.name));

/** The subpages that this one can be put into. One that has others in it stays on the first level. */
export function possibleParents(subpages: Iterable<Subpage>, { id, scope }: Subpage): Subpage[] {
  const all = [...subpages];
  if (all.some(({ parentId }) => parentId === id)) return [];
  return subpagesIn(all, { scope, parentId: null }).filter((subpage) => subpage.id !== id);
}

/** Null when it cannot be in this parent. */
export function createSubpage(
  tx: Tx,
  { name, scope, parentId }: Pick<Subpage, 'name'> & Place,
): Subpage | null {
  if (parentId) {
    const parent = tx.get('subpages', parentId);
    if (parent?.parentId !== null || parent.scope !== scope) return null;
  }
  const now = nowIso();
  const subpage: Subpage = {
    id: createId('sub'),
    scope,
    parentId,
    name: name.trim(),
    order: lastPlace(subpagesIn(tx.list('subpages'), { scope, parentId })),
    createdAt: now,
    updatedAt: now,
  };
  tx.put('subpages', subpage);
  return subpage;
}

export function updateSubpage(
  tx: Tx,
  id: Id,
  patch: Partial<Pick<Subpage, 'name' | 'order'>>,
): void {
  tx.update('subpages', id, { ...patch, updatedAt: nowIso() });
}

/** Puts it behind all others in its new place. False when it cannot be there. */
export function moveSubpage(tx: Tx, id: Id, parentId: Id | null): boolean {
  const all = tx.list('subpages');
  const subpage = tx.get('subpages', id);
  if (!subpage) return false;
  if (parentId && !possibleParents(all, subpage).some((parent) => parent.id === parentId)) {
    return false;
  }
  if (subpage.parentId === parentId) return true;
  tx.update('subpages', id, {
    parentId,
    order: lastPlace(subpagesIn(all, { scope: subpage.scope, parentId })),
    updatedAt: nowIso(),
  });
  return true;
}

/**
 * Also deletes the subpages in it, and the views that are nowhere else. What is on them stays, as it is in the main page
 * anyway.
 */
export function deleteSubpage(tx: Tx, id: Id): void {
  const doomed = new Set(
    tx.list('subpages').flatMap((subpage) => (subpage.parentId === id ? [subpage.id] : [])),
  ).add(id);
  const survives = (subpageId: Id) => !doomed.has(subpageId);
  for (const scope of SUBPAGE_SCOPES) {
    for (const { id: recordId, subpageIds } of tx.list(scope)) {
      if (subpageIds.every(survives)) continue;
      tx.update(scope, recordId, { subpageIds: subpageIds.filter(survives) });
    }
  }
  for (const { id: viewId, subpageIds } of tx.list('savedViews')) {
    if (subpageIds.every(survives)) continue;
    const left = subpageIds.filter(survives);
    if (left.length > 0) tx.update('savedViews', viewId, { subpageIds: left });
    else tx.remove('savedViews', viewId);
  }
  for (const subpageId of doomed) tx.remove('subpages', subpageId);
}

/** Puts records on subpages, or takes them off, and leaves their other ones alone. */
export function putOnSubpages(
  tx: Tx,
  scope: SubpageScope,
  ids: readonly Id[],
  { add = [], remove = [] }: { add?: readonly Id[]; remove?: readonly Id[] },
): void {
  const added = add.filter((subpageId) => tx.get('subpages', subpageId)?.scope === scope);
  for (const id of ids) {
    const before = tx.get(scope, id)?.subpageIds;
    if (!before) continue;
    const kept = before.filter((subpageId) => !remove.includes(subpageId));
    const subpageIds = [...new Set([...kept, ...added])];
    if (subpageIds.join() === before.join()) continue;
    tx.update(scope, id, { subpageIds, updatedAt: nowIso() });
  }
}
