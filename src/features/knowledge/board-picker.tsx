import { createNewBoard, transact, undoHandle, useEntities } from '@/data';
import { addConceptToBoard, findFreeSpots, withTitle, type Id } from '@/domain';
import { plural } from '@/shared/lib/format';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionPicker, type Option } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';

/** Adds concepts to a chosen or new board, beneath what is already there. */
export function openBoardPicker(
  anchor: PopupAnchor,
  conceptIds: readonly Id[],
  onAdded?: (boardId: Id) => void,
): void {
  openPopover(anchor, (close) => (
    <BoardPicker conceptIds={conceptIds} onDone={close} onAdded={onAdded} />
  ));
}

function BoardPicker({
  conceptIds,
  onDone,
  onAdded,
}: {
  conceptIds: readonly Id[];
  onDone: () => void;
  onAdded?: (boardId: Id) => void;
}) {
  const boards = useEntities((state) => state.boards);
  const nodes = useEntities((state) => state.boardNodes);
  const wanted = new Set(conceptIds);
  const present = new Map<Id, number>();
  for (const node of nodes.values()) {
    if (wanted.has(node.conceptId)) present.set(node.boardId, (present.get(node.boardId) ?? 0) + 1);
  }

  const add = (target: Id | { name: string }) => {
    const board = transact({ label: 'Add to board' }, (tx) => {
      const chosen =
        typeof target === 'string' ? tx.get('boards', target) : createNewBoard(tx, target);
      if (!chosen) return null;
      const existing = tx.list('boardNodes').filter((node) => node.boardId === chosen.id);
      // Not into a frame, which he does not see from here.
      const frames = tx.list('boardFrames').filter((frame) => frame.boardId === chosen.id);
      const taken = [...existing, ...frames.map(withTitle)];
      findFreeSpots(taken, conceptIds.length).forEach((spot, index) => {
        addConceptToBoard(tx, chosen.id, conceptIds[index]!, spot);
      });
      return chosen;
    });
    if (!board) return;
    toast({
      title: `Added ${plural(conceptIds.length, 'concept')} to “${board.name}”`,
      action: { label: 'Undo', onClick: undoHandle() },
    });
    onAdded?.(board.id);
  };

  return (
    <OptionPicker
      label="Boards"
      placeholder="Find or create a board…"
      multiple={false}
      options={[...boards.values()]
        .toSorted((a, b) => a.name.localeCompare(b.name))
        .map((board): Option => ({
          value: board.id,
          label: board.name,
          hint: present.get(board.id) === conceptIds.length ? 'already there' : undefined,
        }))}
      value={[]}
      onChange={([id]) => id && add(id)}
      onCreate={(name) => add({ name })}
      onDone={onDone}
    />
  );
}
