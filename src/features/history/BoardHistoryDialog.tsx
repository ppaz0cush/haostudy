import { useEntities } from '@/data';
import { drawingOf, type Id } from '@/domain';
import { Dialog } from '@/shared/ui/Dialog';
import { EmptyState } from '@/shared/ui/feedback';
import { DrawingHistory } from './DrawingHistory';
import { closeHistory } from './history-session';
import { TrashLink } from './TrashLink';

/** Everything that was drawn on a board before, with a way back to it. */
export function BoardHistoryDialog({ id }: { id: Id }) {
  const board = useEntities((state) => state.boards.get(id));
  const drawingId = board && drawingOf(board);
  return (
    <Dialog
      open
      onOpenChange={closeHistory}
      title="Version history"
      description={board?.name}
      className="top-[6vh] h-[88vh] max-h-none w-[min(64rem,calc(100vw-2rem))]"
    >
      {drawingId ? (
        <DrawingHistory ids={[drawingId]} chosen={drawingId} onChoose={() => {}} />
      ) : (
        <EmptyState
          title="This board no longer exists"
          description="What was deleted can be restored from the trash, with what is drawn on it."
          action={<TrashLink />}
        />
      )}
    </Dialog>
  );
}
