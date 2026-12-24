import type { Id } from '../entities/common';
import type { DocBlock } from '../entities/document';
import type { Drawing } from '../entities/drawing';

export const DRAWING_BLOCK = 'drawing';

const DRAWING_SCHEME = 'drawing:';

export const drawingUrl = (id: Id): string => `${DRAWING_SCHEME}${id}`;

export const drawingIdFromUrl = (url: string): Id | null =>
  url.startsWith(DRAWING_SCHEME) ? url.slice(DRAWING_SCHEME.length) : null;

/** The drawings that a document shows. */
export function referencedDrawingIds(blocks: readonly DocBlock[]): Id[] {
  return blocks.flatMap((block) => [
    ...(block.type === DRAWING_BLOCK && block.props.drawingId
      ? [String(block.props.drawingId)]
      : []),
    ...referencedDrawingIds(block.children),
  ]);
}

/** The files that a drawing needs, including those of versions the user has not decided about. */
export const drawingAttachmentIds = ({ content, conflicts, preview }: Drawing): Id[] => [
  ...[content, ...conflicts].flatMap(({ files }) => Object.values(files)),
  ...(preview ? [preview.attachmentId] : []),
];
