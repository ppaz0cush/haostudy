import { createNewBoard, transact, undoHandle, useEntities } from '@/data';
import { addConceptToBoard, drawingOf, findFreeSpots, withTitle, type Id, type Tx } from '@/domain';
import { plural } from '@/shared/lib/format';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionPicker, type Option } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';

interface BoardPickerOptions {
  onAdded?: ((boardId: Id) => void) | undefined;
  /** Places them. Without it, they stand in rows. */
  place?: ((tx: Tx, boardId: Id) => void) | undefined;
  /** The board that they come from is not offered. */
  except?: Id | undefined;
}

/** Adds concepts to a chosen or new board, beneath what is already there. */
export function openBoardPicker(
  anchor: PopupAnchor,
  conceptIds: readonly Id[],
  options: BoardPickerOptions = {},
): void {
  openPopover(anchor, (close) => (
    <BoardPicker conceptIds={conceptIds} onDone={close} {...options} />
  ));
}

const placeInRows = (tx: Tx, boardId: Id, conceptIds: readonly Id[]) => {
  const existing = tx.list('boardNodes').filter((node) => node.boardId === boardId);
  // Not into a frame, which he does not see from here.
  const frames = tx.list('boardFrames').filter((frame) => frame.boardId === boardId);
  findFreeSpots([...existing, ...frames.map(withTitle)], conceptIds.length).forEach(
    (spot, index) => {
      addConceptToBoard(tx, boardId, conceptIds[index]!, spot);
    },
  );
};

function BoardPicker({
  conceptIds,
  onDone,
  onAdded,
  place,
  except,
}: BoardPickerOptions & { conceptIds: readonly Id[]; onDone: () => void }) {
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
      if (place) place(tx, chosen.id);
      else placeInRows(tx, chosen.id, conceptIds);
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
        // Nobody would see a concept on a drawing.
        .filter((board) => board.id !== except && !drawingOf(board))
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
