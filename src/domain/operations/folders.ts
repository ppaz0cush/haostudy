import type { Folder, Id } from '../entities';
import { createId, nowIso } from '../ids';
import { canBeIn, withAllBelow } from '../queries/tree';
import type { Tx } from '../transaction';
import { lastPlace } from './ordering';

const besides = (tx: Tx, parentId: Id | null): Folder[] =>
  tx.list('folders').filter((folder) => folder.parentId === parentId);

/** Null when the folder in which it is to be does not exist. */
export function createFolder(
  tx: Tx,
  { name, parentId = null }: Pick<Folder, 'name'> & Partial<Pick<Folder, 'parentId'>>,
): Folder | null {
  if (parentId && !tx.get('folders', parentId)) return null;
  const now = nowIso();
  const folder: Folder = {
    id: createId('fol'),
    name: name.trim(),
    parentId,
    order: lastPlace(besides(tx, parentId)),
    createdAt: now,
    updatedAt: now,
  };
  tx.put('folders', folder);
  return folder;
}

export function renameFolder(tx: Tx, id: Id, name: string): void {
  tx.update('folders', id, { name: name.trim(), updatedAt: nowIso() });
}

/** Puts it behind the others in its new place, with everything in it. False when that is in itself, or does not exist. `reorder` gives it another place among them. */
export function moveFolder(tx: Tx, id: Id, parentId: Id | null): boolean {
  const folder = tx.get('folders', id);
  const folders = { get: (folderId: Id) => tx.get('folders', folderId) };
  if (!folder || !canBeIn(folders, id, parentId)) return false;
  if (folder.parentId === parentId) return true;
  const order = lastPlace(besides(tx, parentId));
  tx.update('folders', id, { parentId, order, updatedAt: nowIso() });
  return true;
}

/** Also deletes the folders and table views in it. They contain no concepts, so none is deleted. */
export function deleteFolder(tx: Tx, id: Id): void {
  const doomed = withAllBelow(tx.list('folders'), [id]);
  for (const view of tx.list('tableViews')) {
    if (doomed.has(view.folderId)) tx.remove('tableViews', view.id);
  }
  for (const folderId of doomed) tx.remove('folders', folderId);
}
