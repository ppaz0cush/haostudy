import type { Id } from '../entities/common';
import type { DocBlock } from '../entities/document';
import { DRAWING_BLOCK } from './drawings';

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

/** What remains of a text without what was written below its headings: an empty line in each of those places. */
export function headingsOf(blocks: readonly DocBlock[]): DocBlock[] {
  const inOrder = (list: readonly DocBlock[]): DocBlock[] =>
    list.flatMap((block) => [block, ...inOrder(block.children)]);
  const all = inOrder(blocks);
  return all.flatMap((block, index) => {
    if (block.type !== 'heading') return [];
    const heading = { ...block, children: [] };
    if (all[index + 1]?.type === 'heading') return [heading];
    return [
      heading,
      { id: crypto.randomUUID(), type: 'paragraph', props: {}, content: [], children: [] },
    ];
  });
}
