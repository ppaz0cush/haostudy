import { create } from 'zustand';
import { findOnlyHere, transact, undoHandle, useEntities, type OnlyHere } from '@/data';
import { deleteBoard, deleteConcepts, type Id } from '@/domain';
import { plural } from '@/shared/lib/format';
import { toast } from '@/shared/ui/toast';

/** Boards that the user may delete together with the concepts that are only on them. */
interface Request {
  boardIds: readonly Id[];
  onDeleted?: () => void;
}
export const useBoardDeletion = create<{ request: Request | null }>()(() => ({ request: null }));
export const closeBoardDeletion = (): void => useBoardDeletion.setState({ request: null });

/** Shows what would go. Nothing happens before the user agrees. */
export const openBoardDeletion = (boardIds: readonly Id[], onDeleted?: () => void): void =>
  useBoardDeletion.setState({ request: { boardIds, onDeleted } });

/** "Delete board and 12 concepts". */
export const deletionLabel = (boardCount: number, conceptCount: number): string =>
  `Delete ${boardCount === 1 ? 'board' : plural(boardCount, 'board')}${andConcepts(conceptCount)}`;
const andConcepts = (count: number) => (count > 0 ? ` and ${plural(count, 'concept')}` : '');

/** Looks once more, because something may have changed since the list was shown. Only what was ticked on it goes, and only if it still would. */
export async function deleteWithConcepts(
  request: Request,
  shown: OnlyHere,
  ticked: ReadonlySet<Id>,
): Promise<void> {
  const listed = [...shown.going, ...shown.staying.map(({ concept }) => concept)];
  const { boards, going } = await findOnlyHere(
    request.boardIds,
    new Set(listed.map(({ id }) => id)),
  );
  // Closing the dialog meanwhile means no.
  if (useBoardDeletion.getState().request !== request) return;

  const ids = new Set(going.flatMap(({ id }) => (ticked.has(id) ? [id] : [])));
  const { concepts } = useEntities.getState();
  const spared = [...ticked].filter((id) => !ids.has(id) && concepts.has(id)).length;
  transact({ label: deletionLabel(boards.length, ids.size) }, (tx) => {
    for (const { id } of boards) deleteBoard(tx, id);
    deleteConcepts(tx, [...ids]);
  });
  const subject =
    boards.length === 1 ? `board “${boards[0]!.name}”` : plural(boards.length, 'board');
  toast({
    title: `Deleted ${subject}`,
    // The first line is cut off when the name is long.
    description: [
      `${boards.length === 1 ? 'It is' : 'They are'} in the trash${ids.size > 0 ? `, together with ${plural(ids.size, 'concept')}` : ''}.`,
      ...(spared > 0
        ? [
            `${plural(spared, 'concept')} ${spared === 1 ? 'stays' : 'stay'} after all, because of what has changed meanwhile.`,
          ]
        : []),
    ].join(' '),
    action: { label: 'Undo', onClick: undoHandle() },
  });
  closeBoardDeletion();
  request.onDeleted?.();
}
