import type { DocBlock } from '../entities/document';

/** Blocks beside each other: a list has two or more columns and nothing else, and a column has ordinary blocks, also a single empty line, but no columns. */
export const COLUMN_LIST = 'columnList';
export const COLUMN = 'column';

/**
 * Takes apart what is no list of columns any more, as the editor does: one column alone becomes the blocks in it, and so do columns in columns and a column without a list. It happens when two
 * computers change the same columns, when a change is taken back, and when a program removes a block. No other block is lost or changed, and what fits stays the same object.
 */
export const withFittingColumns = (blocks: readonly DocBlock[]): readonly DocBlock[] =>
  fit(blocks, false);

function fit(blocks: readonly DocBlock[], isInColumn: boolean): readonly DocBlock[] {
  const next = blocks.flatMap((block): readonly DocBlock[] => {
    if (block.type === COLUMN) return fit(block.children, isInColumn);
    if (block.type !== COLUMN_LIST) return [withChildren(block, fit(block.children, isInColumn))];
    const columns = columnsIn(block.children);
    return isInColumn || columns.length < 2
      ? columns.flatMap(({ children }) => children)
      : [withChildren(block, columns)];
  });
  return sameOr(blocks, next);
}

/** What stands between the columns is a column of its own. */
function columnsIn(children: readonly DocBlock[]): DocBlock[] {
  const columns: DocBlock[] = [];
  let between: DocBlock | null = null;
  for (const child of children) {
    const isColumn = child.type === COLUMN;
    const inside = fit(isColumn ? child.children : [child], true);
    if (isColumn) between = null;
    if (inside.length === 0) continue;
    if (isColumn) columns.push(withChildren(child, inside));
    else if (between) between.children.push(...inside);
    else {
      between = { id: `${child.id}-column`, type: COLUMN, props: {}, children: [...inside] };
      columns.push(between);
    }
  }
  return columns;
}

const sameOr = (blocks: readonly DocBlock[], next: readonly DocBlock[]) =>
  next.length === blocks.length && next.every((block, index) => block === blocks[index])
    ? blocks
    : next;

function withChildren(block: DocBlock, children: readonly DocBlock[]): DocBlock {
  const next = sameOr(block.children, children);
  return next === block.children ? block : { ...block, children: [...next] };
}
