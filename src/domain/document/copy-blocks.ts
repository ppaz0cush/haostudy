import type { Id } from '../entities/common';
import type { DocBlock } from '../entities/document';
import { COLUMN_LIST } from './columns';
import { DRAWING_BLOCK } from './drawings';
import { isFoldable } from './vocabulary';

/** The same content as blocks of their own, showing the copies of the drawings that `drawings` knows. */
export const copyBlocks = (
  blocks: readonly DocBlock[],
  drawings: ReadonlyMap<Id, Id>,
): DocBlock[] =>
  blocks.map((block) => {
    const drawingId = block.type === DRAWING_BLOCK && drawings.get(String(block.props.drawingId));
    return {
      ...block,
      id: crypto.randomUUID(),
      props: drawingId ? { ...block.props, drawingId } : block.props,
      children: copyBlocks(block.children, drawings),
    };
  });

/**
 * What remains of a text without what was written below its headings: an empty line in each of those places. It is
 * inside of a heading that folds, like the text was. Columns stay when there is a heading in one of them.
 */
export const headingsOf = (blocks: readonly DocBlock[]): DocBlock[] =>
  blocks.flatMap((block, index) => {
    if (block.type === COLUMN_LIST) {
      const columns = block.children.map((column) => headingsOf(column.children));
      if (columns.every((headings) => headings.length === 0)) return [];
      const children = columns.map((headings, at) => ({
        ...block.children[at]!,
        children: headings.length > 0 ? headings : [emptyLine()],
      }));
      return [{ ...block, children }];
    }
    if (block.type !== 'heading') return headingsOf(block.children);
    const next = block.children[0] ?? blocks[index + 1];
    const below = [
      ...(next?.type === 'heading' ? [] : [emptyLine()]),
      ...headingsOf(block.children),
    ];
    return isFoldable(block)
      ? [{ ...block, children: below }]
      : [{ ...block, children: [] }, ...below];
  });

const emptyLine = (): DocBlock => ({
  id: crypto.randomUUID(),
  type: 'paragraph',
  props: {},
  content: [],
  children: [],
});
