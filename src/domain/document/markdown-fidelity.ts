import type { DocBlock, DocInline, DocTable } from '../entities/document';
import { markdownToBlocks } from './markdown-parser';
import { blocksToMarkdown } from './markdown-writer';
import { isEmptyDocument, isTable } from './plain-text';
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
      content: isTable(block.content) ? joinedTable(block.content) : joined(block.content),
      children: withoutTrifles(block.children),
    }));

const joinedTable = (table: DocTable): DocTable => ({
  ...table,
  rows: table.rows.map(({ cells }) => ({
    cells: cells.map((cell) =>
      Array.isArray(cell) ? joined(cell) : { ...cell, content: joined(cell.content) },
    ),
  })),
});

const joined = <T extends DocInline>(items: readonly T[] = []): T[] => {
  const result: T[] = [];
  for (const item of items) {
    const last = result.at(-1);
    if (item.type === 'link') result.push({ ...item, content: joined(item.content) });
    else if (last?.type === 'text' && isSameContent(last.styles, item.styles)) {
      result[result.length - 1] = { ...last, text: last.text + item.text };
    } else if (item.text !== '') result.push(item);
  }
  return result;
};
