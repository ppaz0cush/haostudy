import { create } from 'zustand';
import {
  drawsConcepts,
  findOnlyUsedHere,
  transact,
  undoHandle,
  useEntities,
  useSharing,
} from '@/data';
import { deleteConcepts, type Id } from '@/domain';
import { plural } from '@/shared/lib/format';
import { toast } from '@/shared/ui/toast';
import { nameOf } from '../concept-name';

interface Request {
  conceptIds: readonly Id[];
  /** Called when they are gone, for example to close the page of one. */
  onDeleted: (() => void) | undefined;
}
export const useDeletion = create<{ request: Request | null }>()(() => ({ request: null }));
export const closeDeletion = (): void => useDeletion.setState({ request: null });

/** “Pod”, or 3 concepts. */
export function describeConcepts(ids: readonly Id[]): string {
  const concept = ids.length === 1 && useEntities.getState().concepts.get(ids[0]!);
  return concept ? `“${nameOf(concept)}”` : plural(ids.length, 'concept');
}

/**
 * Deletes concepts from everywhere: at once, with “Undo”, or after the question what goes along when drawings on their pages lead to others (`DeletionHost`).
 * Without a connection nobody knows where else they are used. Then he can only delete these.
 */
export function removeConcepts(conceptIds: readonly Id[], onDeleted?: () => void): void {
  if (conceptIds.some(drawsConcepts)) {
    useDeletion.setState({ request: { conceptIds, onDeleted } });
  } else {
    remove({ conceptIds, onDeleted }, []);
  }
}

/** One step, so that one undo brings everything back. */
export function remove({ conceptIds, onDeleted }: Request, along: readonly Id[], note = ''): void {
  const what = describeConcepts(conceptIds);
  const { conceptIds: shared } = useSharing.getState();
  const wasShared = [...conceptIds, ...along].some((id) => shared.has(id));
  transact({ label: `Delete ${what}` }, (tx) => deleteConcepts(tx, [...conceptIds, ...along]));
  const isOne = conceptIds.length === 1;
  const others = along.length > 0 ? `, and ${plural(along.length, 'other concept')}` : '';
  toast({
    title: `Deleted ${what}`,
    description: `${isOne ? 'It is' : 'They are'} in the trash, with ${isOne ? 'its page' : 'their pages'}${others}.${wasShared ? ' As soon as that is saved, nobody can read any more what was shared.' : ''}${note}`,
    action: { label: 'Undo', onClick: undoHandle() },
  });
  onDeleted?.();
}

/**
 * Looks once more, because something may have changed since the list was shown. What he has decided himself is done. What was only chosen because nothing else used it stays when something does by now.
 */
export async function removeWith(
  request: Request,
  chosen: ReadonlySet<Id>,
  decided: ReadonlyMap<Id, boolean>,
): Promise<void> {
  const find = await findOnlyUsedHere(request.conceptIds);
  // Closing the dialog meanwhile means no.
  if (useDeletion.getState().request !== request) return;
  const along = find(decided).flatMap(({ concept, goes }) =>
    goes && chosen.has(concept.id) ? [concept.id] : [],
  );
  const spared = chosen.size - along.length;
  closeDeletion();
  remove(
    request,
    along,
    spared > 0
      ? ` ${plural(spared, 'concept')} ${spared === 1 ? 'stays' : 'stay'} after all, because of what has changed meanwhile.`
      : '',
  );
}
