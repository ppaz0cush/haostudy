import { restoreDrawingVersion, restoreText, type TextOwner } from '@/data';
import type { Id } from '@/domain';
import { reasonOf } from '@/shared/lib/format';
import { toast } from '@/shared/ui/toast';
import { closeHistory } from './history-session';

async function restore(
  what: 'text' | 'drawing',
  run: () => Promise<() => void | Promise<void>>,
): Promise<void> {
  const attempt = async <T>(step: () => T | Promise<T>): Promise<T | undefined> => {
    try {
      return await step();
    } catch (error) {
      toast({ title: `The ${what} was not changed`, description: reasonOf(error) });
      return undefined;
    }
  };
  const undo = await attempt(run);
  if (!undo) return;
  closeHistory();
  toast({
    title: `Restored the earlier ${what}`,
    description: `The ${what} from before is in the version history.`,
    action: { label: 'Undo', onClick: () => void attempt(undo) },
  });
}

export const restoreTextVersion = (owner: TextOwner, revision: number): Promise<void> =>
  restore('text', () => restoreText(owner, revision));

export const restoreDrawing = (id: Id, revision: number): Promise<void> =>
  restore('drawing', () => restoreDrawingVersion(id, revision));
