import type { DocBlock, DocInline, DocTable } from '../entities/document';
import { isSameContent } from './same-content';

/** The same text, without pieces that are divided although they look the same. */
export const joinPieces = <T extends DocInline>(items: readonly T[] = []): T[] => {
  const result: T[] = [];
  for (const item of items) {
    const last = result.at(-1);
    if (item.type === 'link') result.push({ ...item, content: joinPieces(item.content) });
    else if (last?.type === 'text' && isSameContent(last.styles, item.styles)) {
      result[result.length - 1] = { ...last, text: last.text + item.text };
    } else if (item.text !== '') result.push(item);
  }
  return result;
};

const joinedTable = (table: DocTable): DocTable => ({
  ...table,
  rows: table.rows.map((row) => ({
    ...row,
    cells: row.cells.map((cell) =>
      Array.isArray(cell) ? joinPieces(cell) : { ...cell, content: joinPieces(cell.content) },
    ),
  })),
});

/** The same for all that a block says itself. */
export const joinContent = (content: DocBlock['content']): DocBlock['content'] =>
  content && ('rows' in content ? joinedTable(content) : joinPieces(content));
