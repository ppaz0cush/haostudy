import type { DocBlock } from '../entities/document';
import { markdownToBlocks } from './markdown-parser';
import { blocksToMarkdown } from './markdown-writer';
import { joinContent } from './pieces';
import { isEmptyDocument } from './plain-text';
import { isSameContent } from './same-content';
import { unknownContent } from './unknown-content';

/**
 * Whether Markdown can express everything in these blocks. If not, for example because of a color, somebody who
 * edits the Markdown and writes it back destroys something without having seen it.
 */
export function fitsMarkdown(blocks: readonly DocBlock[]): boolean {
  if (unknownContent(blocks).length > 0) return false;
  const essential = withoutTrifles(blocks);
  const again = markdownToBlocks(blocksToMarkdown(essential));
  return isSameContent(withoutTrifles(again), essential);
}

/**
 * Leaves out what nobody would miss: ids, empty lines, and where text of the same style consists of several pieces.
 */
const withoutTrifles = (blocks: readonly DocBlock[]): DocBlock[] =>
  blocks
    .filter((block) => !isEmptyDocument([block]))
    .map((block) => ({
      ...block,
      id: '',
      content: joinContent(block.content) ?? [],
      children: withoutTrifles(block.children),
    }));
