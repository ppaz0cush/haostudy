import type { DocBlock, DocInline, DocTable } from '../entities/document';

export const isTable = (content: DocBlock['content']): content is DocTable =>
  content !== undefined && !Array.isArray(content);

export const inlineToText = (content: readonly DocInline[]): string =>
  content.map((item) => (item.type === 'link' ? inlineToText(item.content) : item.text)).join('');

export const cellContent = (cell: DocTable['rows'][number]['cells'][number]): DocInline[] =>
  Array.isArray(cell) ? cell : cell.content;

/** Readable text without formatting, one line per block. */
export function documentToPlainText(blocks: readonly DocBlock[]): string {
  const lines: string[] = [];
  const visit = (block: DocBlock) => {
    if (isTable(block.content)) {
      for (const row of block.content.rows) {
        lines.push(row.cells.map((cell) => inlineToText(cellContent(cell))).join(' | '));
      }
    } else if (block.content?.length) {
      lines.push(inlineToText(block.content));
    } else if (typeof block.props.caption === 'string' && block.props.caption) {
      lines.push(block.props.caption);
    }
    block.children.forEach(visit);
  };
  blocks.forEach(visit);
  return lines.join('\n').trim();
}

/** True when the document has nothing worth keeping, e.g. one empty paragraph. */
export const isEmptyDocument = (blocks: readonly DocBlock[]): boolean =>
  blocks.every(
    (block) =>
      block.type === 'paragraph' &&
      Array.isArray(block.content) &&
      inlineToText(block.content).trim() === '' &&
      block.children.length === 0,
  );
