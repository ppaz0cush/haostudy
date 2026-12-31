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

/** The text of a block without the blocks inside of it: one line, or one for each row of a table. */
export function linesOf(block: DocBlock): string[] {
  if (isTable(block.content)) {
    return block.content.rows.map((row) =>
      row.cells.map((cell) => inlineToText(cellContent(cell))).join(' | '),
    );
  }
  if (inlineContent(block).length > 0) return [inlineToText(inlineContent(block))];
  // A diagram has a name instead. That of a file is in its caption, if it means something.
  const title = block.type === 'diagram' ? block.props.name : block.props.caption;
  return typeof title === 'string' && title ? [title] : [];
}

/** Readable text without formatting, one line per block. */
export function documentToPlainText(blocks: readonly DocBlock[]): string {
  const lines: string[] = [];
  const visit = (block: DocBlock) => {
    lines.push(...linesOf(block));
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
