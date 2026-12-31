import type { Id } from '../entities/common';
import type { DocBlock } from '../entities/document';

export const DRAWING_BLOCK = 'drawing';

const DRAWING_SCHEME = 'drawing:';

export const drawingUrl = (id: Id): string => `${DRAWING_SCHEME}${id}`;

export const drawingIdFromUrl = (url: string): Id | null =>
  url.startsWith(DRAWING_SCHEME) ? url.slice(DRAWING_SCHEME.length) : null;

export const drawingBlock = (drawingId: Id, caption = ''): DocBlock => ({
  id: crypto.randomUUID(),
  type: DRAWING_BLOCK,
  props: { drawingId, caption },
  children: [],
});

/** The drawings that a document shows, also those in its diagrams. */
export function referencedDrawingIds(blocks: readonly DocBlock[]): Id[] {
  return blocks.flatMap((block) => [
    ...(block.type === DRAWING_BLOCK && block.props.drawingId
      ? [String(block.props.drawingId)]
      : []),
    ...referencedDrawingIds(block.children),
  ]);
}
