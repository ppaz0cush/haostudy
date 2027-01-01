import type { DocBlock, DocTable } from '../entities/document';
import { MERMAID_BLOCK } from '../mermaid/kinds';
import { CALLOUT_BLOCK, calloutKind } from './callouts';
import { COLUMN, COLUMN_LIST } from './columns';
import { DRAWING_BLOCK, drawingUrl } from './drawings';
import { longerThanIn, writeInline, writeNoteSign } from './inline-markdown';
import { inlineToText } from './inline-text';
import { cellContent, inlineContent, isTable } from './plain-text';
import { BLOCK_KINDS, isFoldable } from './vocabulary';

/**
 * Portable export. Words with a note are `{==words==}{>>note<<}`. Formatting that Markdown cannot express (colors, sizes) is dropped. It knows nesting only within
 * lists, callouts and what can be folded: what is nested below any other block follows it.
 */
export const blocksToMarkdown = (blocks: readonly DocBlock[]): string =>
  `${writeBlocks(blocks).join('\n').trim()}\n`;

const LIST_TYPES = new Set(['bulletListItem', 'numberedListItem', 'checkListItem']);
const isListItem = (block: DocBlock | undefined) => LIST_TYPES.has(block?.type ?? '');

function writeBlocks(blocks: readonly DocBlock[]): string[] {
  const lines: string[] = [];
  let number = 0;
  let previous: DocBlock | undefined;
  for (const block of blocks) {
    if (block.type !== 'numberedListItem') number = 0;
    else number = number > 0 ? number + 1 : Number(block.props.start) || 1;
    const written = writeWithChildren(block, number);
    if (written.length === 0) continue;
    if (previous && !(isListItem(previous) && isListItem(block))) lines.push('');
    lines.push(...written);
    previous = block;
  }
  return lines;
}

function writeWithChildren(block: DocBlock, number: number): string[] {
  const children = writeBlocks(block.children);
  if (block.type === CALLOUT_BLOCK) return writeCallout(block, children);
  if (isFoldable(block)) return writeFoldable(block, children);
  if (block.type === COLUMN_LIST || block.type === COLUMN) return writeColumns(block, children);
  const lines = writeBlock(block);
  // Without an empty line, a paragraph would continue the text above it.
  const isInnerList = isListItem(block) && isListItem(block.children[0]);
  if (lines.length > 0 && children.length > 0 && !isInnerList) lines.push('');
  lines.push(...children);
  if (!isListItem(block)) return lines;
  const marker = number > 0 ? `${number}. ` : '- ';
  const indent = ' '.repeat(marker.length);
  return lines.map((line, index) => (index === 0 ? marker : line && indent) + line);
}

function writeCallout(block: DocBlock, children: string[]): string[] {
  const own = writeBlock({ ...block, type: 'paragraph' });
  const lines =
    own.length > 0 && children.length > 0 ? [...own, '', ...children] : [...own, ...children];
  const marker = `[!${calloutKind(block.props).toUpperCase()}]`;
  return [marker, ...lines].map((line) => (line ? `> ${line}` : '>'));
}

/** As on GitHub, where Markdown has no signs of its own for this. */
function writeFoldable(block: DocBlock, children: string[]): string[] {
  const words = writeInline(inlineContent(block)).replace(/\n/g, ' ');
  const text = withNote(block, words ? [words] : []).join(' ');
  const heading = `h${Number(block.props.level ?? 1)}`;
  const title = block.type === 'heading' ? `<${heading}>${text}</${heading}>` : text;
  const inner = children.length > 0 ? ['', ...children, ''] : [];
  return ['<details>', `<summary>${title}</summary>`, ...inner, '</details>'];
}

/** Markdown has nothing for this. Where nobody knows these tags, what is in them stands below each other. */
function writeColumns({ type, props }: DocBlock, children: string[]): string[] {
  if (type === COLUMN_LIST) return ['<columns>', ...children, '</columns>'];
  const { width = 1 } = props;
  const inside = children.length > 0 ? ['', ...children, ''] : [];
  return [width === 1 ? '<column>' : `<column width="${width}">`, ...inside, '</column>'];
}

/** The note of a block is the last thing in its text. What has no text, such as a table, has it in a line of its own. */
function withNote({ type, props }: DocBlock, lines: string[]): string[] {
  if (!props.note) return lines;
  const note = writeNoteSign(String(props.note));
  const isText = (BLOCK_KINDS[type]?.content ?? 'inline') === 'inline';
  if (!isText || lines.length === 0) return [...lines, note];
  return [...lines.slice(0, -1), `${lines.at(-1)} ${note}`.trimStart()];
}

/** Without the marker of a list. Nothing for a paragraph without text, which is only an empty line in the editor. */
const writeBlock = (block: DocBlock): string[] => withNote(block, writeOwn(block));

function writeOwn(block: DocBlock): string[] {
  const { type, props, content } = block;
  if (isTable(content)) return writeTable(content);
  const inline = writeInline(inlineContent(block));
  const lines = inline.split('\n').map(escapeStart);
  switch (type) {
    case 'heading':
      return [`${'#'.repeat(Number(props.level ?? 1))} ${escapeEnd(inline.replace(/\n/g, ' '))}`];
    case 'bulletListItem':
    case 'numberedListItem':
      return lines;
    case 'checkListItem':
      return [`[${props.checked ? 'x' : ' '}] ${lines[0]}`, ...lines.slice(1)];
    case 'quote':
      return lines.map((line) => `> ${line}`);
    case 'codeBlock':
      return writeCode(
        inlineToText(inlineContent(block)),
        props.language === 'text' ? '' : String(props.language ?? ''),
      );
    case MERMAID_BLOCK:
      return writeMermaid(String(props.code ?? ''), String(props.name ?? ''));
    case 'image':
      return [`![${String(props.caption ?? props.name ?? '')}](${String(props.url ?? '')})`];
    case DRAWING_BLOCK:
      return [`![${String(props.caption ?? '')}](${drawingUrl(String(props.drawingId ?? ''))})`];
    case 'divider':
      return ['---'];
    case 'video':
    case 'audio':
    case 'file':
      return [`[${String(props.name || props.caption || type)}](${String(props.url ?? '')})`];
    default:
      return inline ? lines : [];
  }
}

function writeCode(code: string, language: string): string[] {
  const fence = longerThanIn(code, 3);
  return [fence + language, ...code.split('\n'), fence];
}

/** As on GitHub. The name stands where others have more about the code, and a backtick there would mean something else. */
function writeMermaid(code: string, name: string): string[] {
  const lines = writeCode(code, [MERMAID_BLOCK, name].filter(Boolean).join(' '));
  return name.includes('`')
    ? [`~~~~${lines[0]!.replace(/^`+/, '')}`, ...lines.slice(1, -1), '~~~~']
    : lines;
}

/** Text such as "1. " or "# " at the start of a line would become a list or a heading. */
const escapeStart = (line: string): string =>
  line
    .replace(/^(\s*)(#{1,6}(?=\s|$)|>|[-+](?=\s|$)|-{3,}\s*$)/, '$1\\$2')
    .replace(/^(\s*\d+)([.)])(?=\s|$)/, '$1\\$2');

/** A heading may be closed by as many signs as it was opened with. */
const escapeEnd = (heading: string): string => heading.replace(/(^|\s)(#+)$/, '$1\\$2');

function writeTable(table: DocTable): string[] {
  const rows = table.rows.map(
    (row) =>
      `| ${row.cells.map((cell) => writeInline(cellContent(cell)).replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ')} |`,
  );
  const columns = table.rows[0]?.cells.length ?? 0;
  rows.splice(1, 0, `| ${Array.from({ length: columns }, () => '---').join(' | ')} |`);
  return rows;
}
