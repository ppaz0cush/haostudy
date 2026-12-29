import { CopyPlus, Plus } from 'lucide-react';
import { createNewBoard, transact, undoHandle } from '@/data';
import type { Id } from '@/domain';
import { openBoardPicker } from '@/features/knowledge';
import { plural } from '@/shared/lib/format';
import { openMenu } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import type { ExplorationCenter } from './exploration-center';
import type { Placement } from './place-concepts';

/** Turns what was found into something permanent: a new board, or part of an existing one. */
export function openSaveMenu(
  anchor: HTMLElement,
  center: ExplorationCenter,
  everything: Placement,
  onSaved: (boardId: Id) => void,
): void {
  const isQuestion = center.type === 'question';
  const placement: Placement = isQuestion
    ? new Map([...everything].filter(([id]) => id !== center.id))
    : everything;
  const name = isQuestion ? center.title : `Around ${center.title}`;
  openMenu(anchor, [
    {
      label: 'New board, arranged like this',
      icon: Plus,
      onSelect: () => {
        const board = transact({ label: 'Create board' }, (tx) =>
          createNewBoard(tx, { name, topicIds: center.topicIds }, placement),
        );
        toast({
          title: `Created “${board.name}”`,
          description: `With ${plural(placement.size, 'concept')}.`,
          action: { label: 'Undo', onClick: undoHandle() },
        });
        onSaved(board.id);
      },
    },
    {
      label: 'Add to an existing board…',
      icon: CopyPlus,
      onSelect: () => openBoardPicker(anchor, [...placement.keys()], { onAdded: onSaved }),
    },
  ]);
}
