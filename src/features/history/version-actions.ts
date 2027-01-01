import { restoreDrawingVersion, restorePage } from '@/data';
import type { Id } from '@/domain';
import { reasonOf } from '@/shared/lib/format';
import { toast } from '@/shared/ui/toast';
import { closeHistory } from './history-session';

async function restore(
  what: 'page' | 'drawing',
  /** Returns how to undo it. Undefined when nothing was replaced. */
  run: () => Promise<(() => Promise<void>) | undefined>,
): Promise<void> {
  const attempt = async (step: () => Promise<void>): Promise<void> => {
    try {
      await step();
    } catch (error) {
      toast({ title: `The ${what} was not changed`, description: reasonOf(error) });
    }
  };
  await attempt(async () => {
    const undo = await run();
    closeHistory();
    toast({
      title: `Restored the earlier ${what}`,
      ...(undo && {
        description: `The ${what} from before is in the version history.`,
        action: { label: 'Undo', onClick: () => void attempt(undo) },
      }),
    });
  });
}

export const restorePageVersion = (conceptId: Id, revision: number): Promise<void> =>
  restore('page', () => restorePage(conceptId, revision));

export const restoreDrawing = (id: Id, revision: number): Promise<void> =>
  restore('drawing', () => restoreDrawingVersion(id, revision));
