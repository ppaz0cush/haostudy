import type { DocBlock, DocInline, DocTable } from '../entities/document';

export const isTable = (content: DocBlock['content']): content is DocTable =>
  typeof content === 'object' && content !== null && 'rows' in content;

/** The text of a block. Kinds from a newer version of the app can have content of another form. */
export const inlineContent = ({ content }: DocBlock): DocInline[] =>
  Array.isArray(content) ? content : [];

export const inlineToText = (content: readonly DocInline[]): string =>
  content.map((item) => ('content' in item ? inlineToText(item.content) : item.text)).join('');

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
    } else if (inlineContent(block).length > 0) {
      lines.push(inlineToText(inlineContent(block)));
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
