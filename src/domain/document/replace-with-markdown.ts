import type { DocBlock } from '../entities/document';
import { fitsMarkdown } from './markdown-fidelity';
import { markdownToBlocks } from './markdown-parser';
import { blocksToMarkdown } from './markdown-writer';

interface Replacement {
  blocks: DocBlock[];
  /** Blocks that would be gone although they have something that Markdown cannot show. */
  endangered: DocBlock[];
}

/**
 * Applies a new text in Markdown to blocks that it was probably made from. A block whose Markdown is still there stays
 * exactly as it is, with its id and everything that Markdown cannot express.
 */
export function replaceWithMarkdown(
  blocks: readonly DocBlock[],
  markdown: string,
  idPrefix: string,
): Replacement {
  const before = blocks.map((block) => ({ block, markdown: blocksToMarkdown([block]) }));
  const kept = new Set<DocBlock>();
  let next = 0;
  const result = markdownToBlocks(markdown, idPrefix).map((added) => {
    const text = blocksToMarkdown([added]);
    const index = before.findIndex((old, place) => place >= next && old.markdown === text);
    const same = before[index];
    if (!same) return added;
    next = index + 1;
    kept.add(same.block);
    return same.block;
  });
  const gone = blocks.filter((block) => !kept.has(block));
  return { blocks: result, endangered: gone.filter((block) => !fitsMarkdown([block])) };
}
