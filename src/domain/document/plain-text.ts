import type { DocBlock, DocInline, DocTable } from '../entities/document';
import { MERMAID_BLOCK } from '../mermaid/kinds';
import { noteWords } from '../notes/note';
import { inlineToText } from './inline-text';
import { groupByNote } from './noted';

export const isTable = (content: DocBlock['content']): content is DocTable =>
  typeof content === 'object' && content !== null && 'rows' in content;

/** The text of a block. Kinds from a newer version of the app can have content of another form. */
export const inlineContent = ({ content }: DocBlock): DocInline[] =>
  Array.isArray(content) ? content : [];

export const cellContent = (cell: DocTable['rows'][number]['cells'][number]): DocInline[] =>
  Array.isArray(cell) ? cell : cell.content;

/** What a block says itself, without its notes and the blocks inside of it: one line, or one for each row of a table or line of a diagram. */
function textLinesOf(block: DocBlock): string[] {
  if (isTable(block.content)) {
    return block.content.rows.map((row) =>
      row.cells.map((cell) => inlineToText(cellContent(cell))).join(' | '),
    );
  }
  if (inlineContent(block).length > 0) return [inlineToText(inlineContent(block))];
  if (block.type === MERMAID_BLOCK) {
    const { name, code } = block.props;
    return [name, ...String(code ?? '').split('\n')].flatMap(
      (line) => String(line ?? '').trim() || [],
    );
  }
  // The name of a file is in its caption, if it means something.
  const { caption } = block.props;
  return typeof caption === 'string' && caption ? [caption] : [];
}

/** Every note on the words of a block, and on the block itself, with what it is on. */
function notedIn(block: DocBlock): { on: string; note: string }[] {
  const { content, props } = block;
  const texts = isTable(content)
    ? content.rows.flatMap(({ cells }) => cells.map(cellContent))
    : [Array.isArray(content) ? content : []];
  const onWords = texts.flatMap((text) =>
    // Pieces within a link are not told apart from outside.
    groupByNote(text.flatMap((item) => ('content' in item ? item.content : item))),
  );
  return [
    ...onWords.map(({ note, content: words }) => ({ on: inlineToText(words), note })),
    { on: textLinesOf(block)[0] ?? '', note: props.note },
  ].flatMap(({ on, note }) => (note ? [{ on, note: String(note) }] : []));
}

export const notesOf = (block: DocBlock): string[] => notedIn(block).map(({ note }) => note);

const wordsInLines = (note: string): string[] => noteWords(note).split('\n').filter(Boolean);

/** The words of the notes, each line on its own. */
export const noteLinesOf = (block: DocBlock): string[] => notesOf(block).flatMap(wordsInLines);

/** What can be read in a block, without the blocks inside of it, each line with what it is a note on. Notes follow its own text. */
export const readableLinesOf = (block: DocBlock): { text: string; noteOn?: string }[] => [
  ...textLinesOf(block).map((text) => ({ text })),
  ...notedIn(block).flatMap(({ on, note }) =>
    wordsInLines(note).map((text) => ({ text, noteOn: on })),
  ),
];

/** What can be read in a block, without the blocks inside of it. Notes follow its own text. */
export const linesOf = (block: DocBlock): string[] => [
  ...textLinesOf(block),
  ...noteLinesOf(block),
];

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
      !block.props.note &&
      Array.isArray(block.content) &&
      inlineToText(block.content).trim() === '' &&
      block.children.length === 0,
  );
