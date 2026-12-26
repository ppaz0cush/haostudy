import { CALLOUT_BLOCK, CALLOUT_KINDS, calloutOfSign, DEFAULT_CALLOUT } from './callouts';
import { DRAWING_BLOCK, drawingIdFromUrl } from './drawings';
import type { DocBlock, DocInline, DocTable, DocText } from '../entities/document';

/**
 * Parses the Markdown subset the app supports: headings, paragraphs, nested bullet / numbered /
 * check lists, quotes, callouts, folded parts, fenced code, tables, images, dividers and inline
 * formatting.
 */
export function markdownToBlocks(markdown: string, idPrefix = 'b'): DocBlock[] {
  let nextId = 0;
  return parseBlocks(markdown.replace(/\r\n?/g, '\n').split('\n'), () => `${idPrefix}${nextId++}`);
}

function parseBlocks(lines: readonly string[], createId: () => string): DocBlock[] {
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

  /** Where a block with this indentation belongs. Closes the points that it does not belong to. */
  const siblingsAt = (indent: number): DocBlock[] => {
    while (openItems.length > 0 && openItems.at(-1)!.indent >= indent) openItems.pop();
    return openItems.at(-1)?.block.children ?? root;
  };
  /** The first paragraph is the text of the callout itself. */
  const callout = (kind: string, inner: readonly string[]): DocBlock => {
    const blocks = parseBlocks(inner, createId);
    const first = blocks[0]?.type === 'paragraph' ? blocks.shift()! : null;
    const children = [...(first?.children ?? []), ...blocks];
    return block(CALLOUT_BLOCK, first?.content ?? [], { kind }, children);
  };
  const flushParagraph = () => {
    if (!paragraph) return;
    const { indent, lines: text } = paragraph;
    paragraph = null;
    siblingsAt(indent).push(block('paragraph', parseInline(text.join(' '))));
  };
  const add = (item: DocBlock, indent: number) => {
    flushParagraph();
    isInItem = false;
    siblingsAt(indent).push(item);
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
      const [, marker = '', language = ''] = fence;
      const code: string[] = [];
      while (++index < lines.length && !endsFence(lines[index] ?? '', marker)) {
        const raw = lines[index] ?? '';
        code.push(raw.startsWith(space) ? raw.slice(space.length) : raw.trimStart());
      }
      add(block('codeBlock', [text(code.join('\n'))], { language: language || 'text' }), indent);
      continue;
    }

    if (trimmed === '') {
      flushParagraph();
      isInItem = false;
      continue;
    }

    const heading = /^(#{1,6})(?:\s+(.*?))?(?:\s+#+)?$/.exec(trimmed);
    if (heading && (indent === 0 || openItems.some((item) => item.indent < indent))) {
      const level = heading[1]!.length;
      add(block('heading', parseInline(heading[2] ?? ''), { level }), indent);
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
      const children = parseBlocks(inner, createId);
      add(
        level
          ? block('heading', parseInline(title), { level, isToggleable: true }, children)
          : block('toggleListItem', parseInline(title), {}, children),
        indent,
      );
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      add(block('divider'), indent);
      continue;
    }

    const image = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(trimmed);
    if (image) {
      const [, caption = '', url = ''] = image;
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
      add(block('table', parseTable(rows)), indent);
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
      add(block('quote', parseInline(quote.join(' ').trim())), indent);
      continue;
    }

    const item = LIST_ITEM.exec(trimmed);
    if (item && !(isMarkerOnly(item) && continuesText(item[1]!, indent))) {
      flushParagraph();
      const [, marker = '-', checkbox, body = ''] = item;
      const siblings = siblingsAt(indent);
      const listBlock = checkbox
        ? block('checkListItem', parseInline(body), { checked: checkbox.toLowerCase() === '[x]' })
        : /\d/.test(marker)
          ? block('numberedListItem', parseInline(body), startOf(marker, siblings))
          : block('bulletListItem', parseInline(body));
      siblings.push(listBlock);
      openItems.push({ indent, block: listBlock });
      isInItem = true;
      continue;
    }

    const openItem = openItems.at(-1);
    if (isInItem && indent > 0 && Array.isArray(openItem?.block.content)) {
      openItem.block.content.push(...parseInline(` ${trimmed}`));
      continue;
    }

    isInItem = false;
    if (!paragraph) siblingsAt(indent);
    paragraph ??= { indent, lines: [] };
    paragraph.lines.push(trimmed);
  }
  flushParagraph();
  return root;
}

/** Backticks after the first ones mean code within a line. */
const FENCE = /^(`{3,}(?!.*`)|~{3,})\s*([\w+#.-]*)/;
const endsFence = (line: string, marker: string): boolean =>
  line.trim().startsWith(marker) && line.trim().replaceAll(marker[0]!, '') === '';

const CALLOUT = new RegExp(`^\\[!(${CALLOUT_KINDS.join('|')})\\]\\s*(.*)$`, 'i');

const FOLD_START = /^<details(?:\s[^>]*)?>/i;
const FOLD_END = /<\/details>$/i;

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

function parseTable(rows: string[]): DocTable {
  const cells = (row: string) =>
    row
      .replace(/^\||\|$/g, '')
      .split(/(?<!\\)\|/)
      .map((cell) => parseInline(cell.trim().replace(/\\\|/g, '|')));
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

/** A character with its backslash is one, so that "\*" never ends what a "*" has begun. */
const INLINE = new RegExp(
  [
    /\\([\\`*_{}[\]()#+\-.!|<>~])/,
    /(?<!`)(`+)(?!`)(.+?)(?<!`)\2(?!`)/,
    /\[((?:\\.|[^\]\\])+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/,
    /\*\*\*((?:\\.|[^\\])+?)\*\*\*/,
    /\*\*((?:\\.|[^\\])+?)\*\*/,
    /__((?:\\.|[^\\])+?)__/,
    /~~((?:\\.|[^\\])+?)~~/,
    /(?<![\w*])\*((?:\\.|[^\s*\\])(?:(?:\\.|[^*\\])*(?:\\.|[^\s*\\]))?)\*(?![\w*])/,
    /(?<!\w)_((?:\\.|[^\s_\\])(?:(?:\\.|[^_\\])*(?:\\.|[^\s_\\]))?)_(?!\w)/,
  ]
    .map(({ source }) => source)
    .join('|'),
);

/** Code gets no other formatting and is not part of links, because the editor cannot open that. */
function parseInline(source: string, styles: DocText['styles'] = {}): DocInline[] {
  const result: DocInline[] = [];
  let rest = source;
  let plain = '';
  const flushPlain = () => {
    if (plain) result.push(text(plain, styles));
    plain = '';
  };
  while (rest) {
    const match = INLINE.exec(rest);
    if (!match) break;
    const [whole, escaped, , code, label, href, both, bold, boldAlt, strike, italic, italicAlt] =
      match;
    plain += rest.slice(0, match.index) + (escaped ?? '');
    rest = rest.slice(match.index + whole.length);
    if (escaped !== undefined) continue;
    flushPlain();
    if (code !== undefined) {
      result.push(text(withoutPadding(code), { code: true }));
    } else if (label !== undefined && href !== undefined) {
      const content = parseInline(label, styles).filter((item) => item.type === 'text');
      result.push({
        type: 'link',
        href,
        content: content.map((item) => (item.styles.code ? text(item.text, styles) : item)),
      });
    } else if (both !== undefined) {
      result.push(...parseInline(both, { ...styles, bold: true, italic: true }));
    } else if ((bold ?? boldAlt) !== undefined) {
      result.push(...parseInline((bold ?? boldAlt)!, { ...styles, bold: true }));
    } else if (strike !== undefined) {
      result.push(...parseInline(strike, { ...styles, strike: true }));
    } else {
      result.push(...parseInline((italic ?? italicAlt)!, { ...styles, italic: true }));
    }
  }
  plain += rest;
  flushPlain();
  return result;
}

const withoutPadding = (code: string): string => /^ (.*[^ ].*) $/.exec(code)?.[1] ?? code;
