import type { DocBlock, DocInline, DocTable, DocText } from '../entities/document';
import { DRAWING_BLOCK, drawingUrl } from './drawings';
import { cellContent, inlineContent, inlineToText, isTable } from './plain-text';

/** Portable export. Formatting that Markdown cannot express (colors, sizes) is dropped. */
export function blocksToMarkdown(blocks: readonly DocBlock[]): string {
  return `${writeBlocks(blocks, '').join('\n').trim()}\n`;
}

const LIST_TYPES = new Set([
  'bulletListItem',
  'numberedListItem',
  'checkListItem',
  'toggleListItem',
]);

function writeBlocks(blocks: readonly DocBlock[], indent: string): string[] {
  const lines: string[] = [];
  let number = 0;
  blocks.forEach((block, index) => {
    number = block.type === 'numberedListItem' ? number + 1 : 0;
    const isList = LIST_TYPES.has(block.type);
    const previous = blocks[index - 1];
    // Only between blocks. The empty lines in code belong to it.
    const isApart = previous && !(isList && LIST_TYPES.has(previous.type));
    if (isApart && lines.at(-1) !== '') lines.push('');
    const written = writeBlock(block, number);
    if (written.some(Boolean)) lines.push(...written.map((line) => (line ? indent + line : line)));
    if (block.children.length > 0) {
      const childIndent = indent + (block.type === 'numberedListItem' ? '   ' : '  ');
      lines.push(...writeBlocks(block.children, isList ? childIndent : indent));
    }
  });
  return lines;
}

function writeBlock(block: DocBlock, number: number): string[] {
  const { type, props, content } = block;
  if (isTable(content)) return writeTable(content);
  const inline = writeInline(inlineContent(block));
  switch (type) {
    case 'heading':
      return [`${'#'.repeat(Number(props.level ?? 1))} ${inline}`];
    case 'bulletListItem':
    case 'toggleListItem':
      return [`- ${inline}`];
    case 'numberedListItem':
      return [`${number}. ${inline}`];
    case 'checkListItem':
      return [`- [${props.checked ? 'x' : ' '}] ${inline}`];
    case 'quote':
      return inline.split('\n').map((line) => `> ${line}`);
    case 'codeBlock': {
      const language = props.language === 'text' ? '' : (props.language ?? '');
      const code = inlineToText(inlineContent(block));
      const fence = '`'.repeat(Math.max(3, longestRun(code) + 1));
      return [fence + String(language), ...code.split('\n'), fence];
    }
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
      return inline.split('\n');
  }
}

/** Code ends at as many backticks as it starts with, so there have to be more than in the code itself. */
const longestRun = (code: string): number =>
  Math.max(0, ...(code.match(/`+/g) ?? []).map((run) => run.length));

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

function writeText({ text, styles }: DocText): string {
  if (!text) return '';
  if (styles.code) {
    const mark = '`'.repeat(longestRun(text) + 1);
    return mark + text + mark;
  }
  const core = text.trim();
  if (!core) return text;
  // Spaces stay outside of the marks: Markdown ignores marks that have a space inside.
  const start = text.indexOf(core);
  const before = text.slice(0, start);
  const after = text.slice(start + core.length);
  let result = core.replace(/([\\`*_[\]])/g, '\\$1');
  if (styles.strike) result = `~~${result}~~`;
  if (styles.italic) result = `*${result}*`;
  if (styles.bold) result = `**${result}**`;
  return before + result + after;
}
