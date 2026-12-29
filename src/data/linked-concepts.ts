import { drawingOf, type Id } from '@/domain';
import { useEntities } from './entity-store';
import { idsIn } from './ids-in';
import { readContent } from './read-content';
import { checkOrFail } from './sync';

/**
 * The concepts that the drawn boards with the priority High lead to, by the id of the drawing. In doubt, one is on it: whatever form its address has, and also when it is
 * only in a version from another computer, between which nobody has chosen yet. It asks for everything new before, and fails when something cannot be read, because then
 * nobody knows what is needed.
 */
export async function readLinkedConcepts(): Promise<ReadonlyMap<Id, readonly Id[]>> {
  await checkOrFail();
  const drawings = [...useEntities.getState().boards.values()]
    .filter(({ priority }) => priority === 'high')
    .flatMap((board) => drawingOf(board) ?? []);
  const linked = await Promise.all(
    drawings.map(async (id) => {
      const drawing = await readContent('drawings', id);
      return [id, [...idsIn(['concept'], drawing ?? null)]] as const;
    }),
  );
  return new Map(linked);
}
