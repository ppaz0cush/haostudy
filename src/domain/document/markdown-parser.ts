import { CALLOUT_BLOCK, CALLOUT_KINDS, calloutOfSign, DEFAULT_CALLOUT } from './callouts';
import { COLUMN, COLUMN_LIST, withFittingColumns } from './columns';
import { DRAWING_BLOCK, drawingIdFromUrl } from './drawings';
import { parseInline, takeNotes, writeNoteSign } from './inline-markdown';
import { MERMAID_BLOCK } from '../mermaid/kinds';
import { BLOCK_KINDS } from './vocabulary';
import type { DocBlock, DocInline, DocTable, DocText } from '../entities/document';

/**
 * Parses the Markdown subset the app supports: headings, paragraphs, nested bullet / numbered /
 * check lists, quotes, callouts, folded parts, columns, fenced code, tables, images, dividers, inline
 * formatting, diagrams of Mermaid, and notes: `{==words==}{>>note<<}`, or `{>>note<<}` at the end of a block for all of it.
 * `isForeign` leaves the signs of notes as they are, for what comes from elsewhere.
 */
export function markdownToBlocks(
  markdown: string,
  idPrefix = 'b',
  { isForeign = false }: { isForeign?: boolean } = {},
): DocBlock[] {
  let nextId = 0;
  const source = markdown.replace(/\r\n?/g, '\n');
  const taken = isForeign ? { markdown: source, notes: null } : takeNotes(source);
  const blocks = parseBlocks(taken.markdown.split('\n'), {
    createId: () => `${idPrefix}${nextId++}`,
    notes: taken.notes,
  });
  return [...withFittingColumns(blocks)];
}

interface Context {
  createId: () => string;
  /** Those of the whole text, by the number that stands in their place. */
  notes: readonly string[] | null;
}

/** A note at the end of a text that does not belong to the words right before it. */
const NOTE_AT_END = /^(.*?)(?<!==\})\s*\{>>(\d+)<<\}$/s;

function parseBlocks(lines: readonly string[], context: Context): DocBlock[] {
  const { createId, notes } = context;
  /** The text of a block, and the note behind it. */
  const withNote = (source: string): { content: DocInline[]; note: string | undefined } => {
    const [, words, at] = (notes?.length && NOTE_AT_END.exec(source)) || [];
    return {
      content: parseInline(words?.trimEnd() ?? source, { notes }),
      note: at === undefined ? undefined : notes?.[Number(at)],
    };
  };
  const textBlock = (
    type: string,
    source: string,
    props: DocBlock['props'] = {},
    children: DocBlock[] = [],
  ): DocBlock => {
    const { content, note } = withNote(source);
    return block(type, content, { ...props, ...(note && { note }) }, children);
  };
  const block = (
    type: string,
    content?: DocBlock['content'],
    props: DocBlock['props'] = {},
    children: DocBlock[] = [],
  ): DocBlock => ({
    id: createId(),
    type,
    props,
    ...(content === undefined ? {} : { content }),
    children,
  });

  const root: DocBlock[] = [];
  /** Points of lists that can still get something nested, which is whatever is indented more. */
  const openItems: { indent: number; block: DocBlock }[] = [];
  /** Whether an indented line still belongs to the text of the last point. */
  let isInItem = false;
  let paragraph: { indent: number; lines: string[] } | null = null;
  /** What has no text of its own, such as a table, as long as nothing follows it. Its note is in the next line. */
  let above: DocBlock | null = null;

  /** Where a block with this indentation belongs. Closes the points that it does not belong to. */
  const siblingsAt = (indent: number): DocBlock[] => {
    while (openItems.length > 0 && openItems.at(-1)!.indent >= indent) openItems.pop();
    return openItems.at(-1)?.block.children ?? root;
  };
  /** The first paragraph is the text of the callout itself. */
  const callout = (kind: string, inner: readonly string[]): DocBlock => {
    const blocks = parseBlocks(inner, context);
    const first = blocks[0]?.type === 'paragraph' ? blocks.shift()! : null;
    const children = [...(first?.children ?? []), ...blocks];
    return block(CALLOUT_BLOCK, first?.content ?? [], { kind, ...first?.props }, children);
  };
  const flushParagraph = () => {
    if (!paragraph) return;
    const { indent, lines: text } = paragraph;
    paragraph = null;
    siblingsAt(indent).push(textBlock('paragraph', text.join(' ')));
  };
  const add = (item: DocBlock, indent: number) => {
    flushParagraph();
    isInItem = false;
    siblingsAt(indent).push(item);
    above = BLOCK_KINDS[item.type]?.content === 'inline' ? null : item;
  };

  /** "The answer is\n5." has no list. Within a point, a bullet or the number 1 begins one. */
  const continuesText = (marker: string, indent: number): boolean =>
    paragraph
      ? indent >= paragraph.indent
      : isInItem && indent > openItems.at(-1)!.indent && Number.parseInt(marker, 10) > 1;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? '';
    const trimmed = line.trim();
    const [space = ''] = /^\s*/.exec(line) ?? [];
    const indent = space.replace(/\t/g, '    ').length;

    const fence = FENCE.exec(trimmed);
    if (fence) {
      const [, marker = '', language = '', name = ''] = fence;
      const code: string[] = [];
      while (++index < lines.length && !endsFence(lines[index] ?? '', marker)) {
        const raw = lines[index] ?? '';
        code.push(raw.startsWith(space) ? raw.slice(space.length) : raw.trimStart());
      }
      add(
        language.toLowerCase() === MERMAID_BLOCK
          ? block(MERMAID_BLOCK, undefined, { code: code.join('\n'), name })
          : block('codeBlock', [text(code.join('\n'))], { language: language || 'text' }),
        indent,
      );
      continue;
    }

    if (trimmed === '') {
      flushParagraph();
      isInItem = false;
      above = null;
      continue;
    }

    const [, noteAt] = (notes && above && /^\{>>(\d+)<<\}$/.exec(trimmed)) || [];
    if (noteAt !== undefined) {
      above!.props.note = notes![Number(noteAt)];
      above = null;
      continue;
    }

    const heading = /^(#{1,6})(?:\s+(.*?))?(?:\s+#+)?$/.exec(trimmed);
    if (heading && (indent === 0 || openItems.some((item) => item.indent < indent))) {
      const level = heading[1]!.length;
      add(textBlock('heading', heading[2] ?? '', { level }), indent);
      continue;
    }

    const asideEnd = ASIDE_START.test(trimmed) ? findEnd(lines, index, ASIDE_START, ASIDE_END) : -1;
    if (asideEnd >= 0) {
      const { kind, inner } = readAside(lines.slice(index, asideEnd + 1), space);
      index = asideEnd;
      add(callout(kind, inner), indent);
      continue;
    }

    const foldEnd = FOLD_START.test(trimmed) ? findEnd(lines, index, FOLD_START, FOLD_END) : -1;
    if (foldEnd >= 0) {
      const { title, level, inner } = readFold(lines.slice(index, foldEnd + 1), space);
      index = foldEnd;
      const children = parseBlocks(inner, context);
      add(
        level
          ? textBlock('heading', title, { level, isToggleable: true }, children)
          : textBlock('toggleListItem', title, {}, children),
        indent,
      );
      continue;
    }

    const columnsEnd = COLUMNS.test(trimmed) ? findEnd(lines, index, COLUMNS, COLUMNS_END) : -1;
    if (columnsEnd >= 0) {
      const inner = withoutTags(lines.slice(index, columnsEnd + 1), space, COLUMNS, COLUMNS_END);
      index = columnsEnd;
      add(block(COLUMN_LIST, undefined, {}, parseBlocks(inner.split('\n'), context)), indent);
      continue;
    }

    const columnEnd = ONE_COLUMN.test(trimmed) ? findEnd(lines, index, ONE_COLUMN, ONE_END) : -1;
    if (columnEnd >= 0) {
      const inner = withoutTags(lines.slice(index, columnEnd + 1), space, ONE_COLUMN, ONE_END);
      index = columnEnd;
      const width = Number(ONE_COLUMN.exec(trimmed)![1]) || 1;
      const inside = parseBlocks(inner.split('\n'), context);
      const children = inside.length > 0 ? inside : [block('paragraph', [])];
      add(block(COLUMN, undefined, width === 1 ? {} : { width }, children), indent);
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      add(block('divider'), indent);
      continue;
    }

    const image = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(trimmed);
    if (image) {
      const [, written = '', url = ''] = image;
      // Nothing in a caption has a meaning, so what looked like a note stands in it again.
      const caption = written.replace(/\{>>(\d+)<<\}/g, (whole, at) =>
        notes?.[Number(at)] === undefined ? whole : writeNoteSign(notes[Number(at)]!),
      );
      const drawingId = drawingIdFromUrl(url);
      add(
        drawingId
          ? block(DRAWING_BLOCK, undefined, { drawingId, caption })
          : block('image', undefined, { url, caption }),
        indent,
      );
      continue;
    }

    if (trimmed.startsWith('|') && TABLE_DIVIDER.test((lines[index + 1] ?? '').trim())) {
      const rows: string[] = [trimmed];
      index++;
      while ((lines[index + 1] ?? '').trim().startsWith('|')) rows.push(lines[++index]!.trim());
      add(block('table', parseTable(rows, notes)), indent);
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quote = [trimmed.replace(/^>\s?/, '')];
      while ((lines[index + 1] ?? '').trim().startsWith('>')) {
        quote.push(lines[++index]!.trim().replace(/^>\s?/, ''));
      }
      const [, kind, rest = ''] = CALLOUT.exec(quote[0]!) ?? [];
      if (kind) {
        add(callout(kind.toLowerCase(), [rest, ...quote.slice(1)]), indent);
        continue;
      }
      add(textBlock('quote', quote.join(' ').trim()), indent);
      continue;
    }

    const item = LIST_ITEM.exec(trimmed);
    if (item && !(isMarkerOnly(item) && continuesText(item[1]!, indent))) {
      flushParagraph();
      const [, marker = '-', checkbox, body = ''] = item;
      const siblings = siblingsAt(indent);
      const listBlock = checkbox
        ? textBlock('checkListItem', body, { checked: checkbox.toLowerCase() === '[x]' })
        : /\d/.test(marker)
          ? textBlock('numberedListItem', body, startOf(marker, siblings))
          : textBlock('bulletListItem', body);
      siblings.push(listBlock);
      above = null;
      openItems.push({ indent, block: listBlock });
      isInItem = true;
      continue;
    }

    const openItem = openItems.at(-1);
    if (isInItem && indent > 0 && Array.isArray(openItem?.block.content)) {
      const { content, note } = withNote(` ${trimmed}`);
      openItem.block.content.push(...content);
      if (note) openItem.block.props.note = note;
      continue;
    }

    isInItem = false;
    above = null;
    if (!paragraph) siblingsAt(indent);
    paragraph ??= { indent, lines: [] };
    paragraph.lines.push(trimmed);
  }
  flushParagraph();
  return root;
}

/** Backticks after the first ones mean code within a line. */
const FENCE = /^(`{3,}(?!.*`)|~{3,})\s*([\w+#.-]*)(?:\s+(.*))?/;
const endsFence = (line: string, marker: string): boolean =>
  line.trim().startsWith(marker) && line.trim().replaceAll(marker[0]!, '') === '';

const CALLOUT = new RegExp(`^\\[!(${CALLOUT_KINDS.join('|')})\\]\\s*(.*)$`, 'i');

const FOLD_START = /^<details(?:\s[^>]*)?>/i;
const FOLD_END = /<\/details>$/i;

const COLUMNS = /^<columns>/i;
const COLUMNS_END = /<\/columns>$/i;
const ONE_COLUMN = /^<column(?:\s+width="([\d.]+)")?\s*>/i;
const ONE_END = /<\/column>$/i;

/** How Notion writes a callout, with its sign in front of the text. */
const ASIDE_START = /^<aside(?:\s[^>]*)?>/i;
const ASIDE_END = /<\/aside>$/i;

/** The line where the part ends that begins here, or -1. */
function findEnd(
  lines: readonly string[],
  start: number,
  startTag: RegExp,
  endTag: RegExp,
): number {
  let depth = 0;
  let fence = '';
  for (let index = start; index < lines.length; index++) {
    const line = lines[index]!.trim();
    if (fence) {
      if (endsFence(line, fence)) fence = '';
      continue;
    }
    fence = FENCE.exec(line)?.[1] ?? '';
    if (startTag.test(line)) depth++;
    if (endTag.test(line) && --depth === 0) return index;
  }
  return -1;
}

const TAG_MARKS: Record<string, string> = { b: '**', strong: '**', i: '*', em: '*', code: '`' };

/** What is between the tags, as if it began at the left. */
const withoutTags = (lines: readonly string[], indent: string, start: RegExp, end: RegExp) =>
  lines
    .map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line.trimStart()))
    .join('\n')
    .replace(start, '')
    .replace(end, '');

const SIGN = /^\s*(?:(\p{Extended_Pictographic}\S*)|<img\s[^>]*?src="([^"]*)"[^>]*>)\s*/u;

function readAside(lines: readonly string[], indent: string) {
  const source = withoutTags(lines, indent, ASIDE_START, ASIDE_END);
  const [written = '', emoji, picture] = SIGN.exec(source) ?? [];
  const known = calloutOfSign(emoji ?? picture ?? '');
  // An emoji without a meaning here is something that the user has chosen, and stays in the text.
  const rest = known || picture ? source.slice(written.length) : source;
  return { kind: known ?? DEFAULT_CALLOUT, inner: rest.trim().split('\n') };
}

function readFold(lines: readonly string[], indent: string) {
  const source = withoutTags(lines, indent, FOLD_START, FOLD_END);
  const [summary = '', written = 'Details'] =
    /^\s*<summary(?:\s[^>]*)?>([\s\S]*?)<\/summary>/i.exec(source) ?? [];
  const [, level, heading] = /^\s*<h([1-6])[^>]*>([\s\S]*)<\/h\1>\s*$/i.exec(written) ?? [];
  const title = (heading ?? written)
    .replace(/<\/?(b|strong|i|em|code)>/gi, (_, tag: string) => TAG_MARKS[tag.toLowerCase()]!)
    .replace(/\s+/g, ' ')
    .trim();
  return { title, level: Number(level ?? 0), inner: source.slice(summary.length).split('\n') };
}

const LIST_ITEM = /^([-*+]|\d+[.)])(?:\s+(?:(\[[ xX]\])(?:\s+|$))?(.*))?$/;

const isMarkerOnly = ([, , checkbox, body]: RegExpExecArray): boolean => !checkbox && !body;

/** Only the first number of a list counts, as in the editor. */
function startOf(marker: string, siblings: readonly DocBlock[]): DocBlock['props'] {
  const start = Number.parseInt(marker, 10);
  return start > 1 && siblings.at(-1)?.type !== 'numberedListItem' ? { start } : {};
}

const TABLE_DIVIDER = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/;

const text = (value: string, styles: DocText['styles'] = {}): DocText => ({
  type: 'text',
  text: value,
  styles,
});

function parseTable(rows: string[], notes: Context['notes']): DocTable {
  // A line between columns is escaped everywhere in a cell.
  const inCells = notes?.map((note) => note.replace(/\\\|/g, '|')) ?? null;
  const cells = (row: string) =>
    row
      .replace(/^\||\|$/g, '')
      .split(/(?<!\\)\|/)
      .map((cell) => parseInline(cell.trim().replace(/\\\|/g, '|'), { notes: inCells }));
  const parsed = rows.map(cells);
  const width = parsed[0]?.length ?? 0;
  return {
    type: 'tableContent',
    headerRows: 1,
    rows: parsed.map((row) => ({
      cells: Array.from({ length: width }, (_, column) => row[column] ?? []),
    })),
  };
}
