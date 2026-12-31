import type { DocBlock, DocInline, DocTable, DocText } from '../entities/document';
import { CALLOUT_BLOCK, calloutKind } from './callouts';
import { BOX_NOTE_BLOCK, DIAGRAM_BLOCK } from './diagrams';
import { DRAWING_BLOCK, drawingUrl } from './drawings';
import { cellContent, inlineContent, inlineToText, isTable } from './plain-text';
import { isFoldable } from './vocabulary';

/**
 * Portable export. Formatting that Markdown cannot express (colors, sizes) is dropped. It knows nesting only within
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
  // A note of a diagram is a title with a text below it as well, and is one of many.
  if (isFoldable(block) || block.type === BOX_NOTE_BLOCK) return writeFoldable(block, children);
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
  const text = writeInline(inlineContent(block)).replace(/\n/g, ' ');
  const heading = `h${Number(block.props.level ?? 1)}`;
  const title = block.type === 'heading' ? `<${heading}>${text}</${heading}>` : text;
  const inner = children.length > 0 ? ['', ...children, ''] : [];
  return ['<details>', `<summary>${title}</summary>`, ...inner, '</details>'];
}

/** Without the marker of a list. Nothing for a paragraph without text, which is only an empty line in the editor. */
function writeBlock(block: DocBlock): string[] {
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
    case 'image':
      return [`![${String(props.caption ?? props.name ?? '')}](${String(props.url ?? '')})`];
    case DRAWING_BLOCK:
      return [`![${String(props.caption ?? '')}](${drawingUrl(String(props.drawingId ?? ''))})`];
    case DIAGRAM_BLOCK: {
      const name = String(props.name ?? '').trim();
      return name ? [writeInline([{ type: 'text', text: name, styles: { bold: true } }])] : [];
    }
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

/** More backticks than the code has in a row, because as many would end it. */
const longerThanIn = (code: string, atLeast: number): string =>
  '`'.repeat(Math.max(atLeast, ...(code.match(/`+/g) ?? []).map((run) => run.length + 1)));

function writeCode(code: string, language: string): string[] {
  const fence = longerThanIn(code, 3);
  return [fence + language, ...code.split('\n'), fence];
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

const writeInline = (content: readonly DocInline[]): string =>
  content
    .map((item) =>
      item.type === 'link' ? `[${writeInline(item.content)}](${item.href})` : writeText(item),
    )
    .join('');

/** What somebody writes about these tags must not fold anything. */
const FOLD_TAG = /<(?=\/?(?:details|summary|aside|h[1-6])\b)/gi;

function writeText({ text, styles }: DocText): string {
  if (!text) return '';
  if (styles.code) return writeInlineCode(text);
  const core = text.trim();
  if (!core) return text;
  // Spaces stay outside of the marks: Markdown ignores marks that have a space inside.
  const start = text.indexOf(core);
  const before = text.slice(0, start);
  const after = text.slice(start + core.length);
  // One "~" often stands for "about", and is only a mark together with another one.
  const marks = styles.strike ? /[\\`*_[\]~]/g : /[\\`*_[\]]|~(?=~)/g;
  let result = core.replace(marks, '\\$&').replace(FOLD_TAG, '\\$&');
  if (styles.strike) result = `~~${result}~~`;
  if (styles.italic) result = `*${result}*`;
  if (styles.bold) result = `**${result}**`;
  return before + result + after;
}

function writeInlineCode(code: string): string {
  const marks = longerThanIn(code, 1);
  // One space at each end belongs to the marks. Backticks need it, and spaces of the code would be taken for it.
  const space = /^`|`$|^ .*[^ ].* $/.test(code) ? ' ' : '';
  return marks + space + code + space + marks;
}
