import { blocksToMarkdown, fitsMarkdown, type DocBlock } from '@/domain';
import type { Part } from './schema';

export const withoutNested = (block: DocBlock): DocBlock => ({ ...block, children: [] });

/** All blocks one after the other, so that a program can point at one of them. */
export const partsOf = (blocks: readonly DocBlock[], depth = 0): Part[] =>
  blocks.flatMap((block) => {
    const own = [withoutNested(block)];
    return [
      {
        id: block.id,
        type: block.type,
        depth,
        markdown: blocksToMarkdown(own).trimEnd(),
        isComplete: fitsMarkdown(own),
      },
      ...partsOf(block.children, depth + 1),
    ];
  });

/**
 * Puts others in the place of one block, which can be nested. Null when there is no block with this id. Everything
 * else stays the same object.
 */
export function replaceIn(
  blocks: readonly DocBlock[],
  id: string,
  replace: (block: DocBlock) => readonly DocBlock[],
): DocBlock[] | null {
  for (const [index, block] of blocks.entries()) {
    if (block.id === id) return blocks.toSpliced(index, 1, ...replace(block));
    const children = replaceIn(block.children, id, replace);
    if (children) return blocks.toSpliced(index, 1, { ...block, children });
  }
  return null;
}
