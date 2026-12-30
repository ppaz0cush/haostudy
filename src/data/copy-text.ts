import { copyBlocks, referencedDrawingIds, type DocBlock, type Id } from '@/domain';
import { copyDrawing } from './drawings';
import { readContent } from './read-content';

/**
 * The blocks of a stored text for use in another one, or those that `choose` takes from it. Its drawings are copied as
 * well, because a drawing belongs to one text: changing it there must not change it here. Fails as a whole rather than
 * sharing one.
 */
export async function copyText(
  id: Id,
  choose: (blocks: readonly DocBlock[]) => readonly DocBlock[] = (blocks) => blocks,
): Promise<DocBlock[]> {
  const text = await readContent('documents', id);
  if (!text) throw new Error('The text is no longer stored');
  return copyContent(choose(text.blocks));
}

/** The same for blocks that are at hand. */
export async function copyContent(blocks: readonly DocBlock[]): Promise<DocBlock[]> {
  const drawings = new Map<Id, Id>();
  for (const drawingId of new Set(referencedDrawingIds(blocks))) {
    drawings.set(drawingId, await copyDrawing(drawingId));
  }
  return copyBlocks(blocks, drawings);
}
