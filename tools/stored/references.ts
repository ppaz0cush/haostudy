import {
  attachmentIdFromUrl,
  cellContent,
  isTable,
  referencedDrawingIds,
  type DocBlock,
  type DocInline,
  type Drawing,
  type Id,
} from '@/domain';

/** The files that a document shows or links to. Text that merely looks like an id is not one. */
export function filesInBlocks(blocks: readonly DocBlock[]): Id[] {
  const found: (Id | null)[] = [];
  const visitText = (items: readonly DocInline[]) => {
    for (const item of items) {
      if (item.type === 'text') continue;
      if ('href' in item) found.push(attachmentIdFromUrl(item.href));
      if (item.content) visitText(item.content);
    }
  };
  const visit = ({ props, content, children }: DocBlock) => {
    for (const value of Object.values(props)) {
      if (typeof value === 'string') found.push(attachmentIdFromUrl(value));
    }
    if (isTable(content)) {
      for (const { cells } of content.rows) cells.forEach((cell) => visitText(cellContent(cell)));
    } else if (content) visitText(content);
    children.forEach(visit);
  };
  blocks.forEach(visit);
  return [...new Set(found.filter((id) => id !== null))];
}

export const drawingsInBlocks = (blocks: readonly DocBlock[]): Id[] => [
  ...new Set(referencedDrawingIds(blocks)),
];

/** The images that somebody put into a drawing, and the picture of the whole. */
export const filesInDrawing = ({ content, conflicts, preview }: Drawing): Id[] => [
  ...new Set([
    ...[content, ...conflicts].flatMap(({ files }) => Object.values(files)),
    ...(preview ? [preview.attachmentId] : []),
  ]),
];
