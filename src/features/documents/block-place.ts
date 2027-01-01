import type { Node } from '@tiptap/pm/model';
import { COLUMN, COLUMN_LIST } from '@/domain';

/** A piece of a document, by the block that contains it: the block may move, the piece moves along. */
export interface Place {
  blockId: string;
  /** The content of the block, without the blocks below it. */
  content: Node;
  /** The piece is from here to there, counted from the start of the content. */
  from: number;
  to: number;
}

/** What holds blocks in the document of the editor. Everything else is the content of one. */
export const holdsBlocks = ({ type }: Node): boolean =>
  ['blockGroup', 'blockContainer', COLUMN_LIST, COLUMN].includes(type.name);

/** Where the content of each block starts. */
export function findContents(doc: Node): Map<string, number> {
  const positions = new Map<string, number>();
  doc.descendants((node, position) => {
    if (node.type.name === 'blockContainer') positions.set(node.attrs.id as string, position + 1);
    return holdsBlocks(node);
  });
  return positions;
}

/** Finds the block with a piece of the document, unless it reaches beyond the content of one. */
export function locate(doc: Node, from: number, to: number): Place | null {
  const $from = doc.resolve(from);
  let { depth } = $from;
  while (depth > 0 && $from.node(depth).type.name !== 'blockContainer') depth--;
  if (depth === 0) return null;
  const start = $from.start(depth);
  const block = $from.node(depth);
  const content = block.firstChild!;
  if (to > start + content.nodeSize) return null;
  return { blockId: block.attrs.id as string, content, from: from - start, to: to - start };
}
