import { DRAWING_BLOCK, drawingIdFromUrl } from './drawings';
import type { DocBlock, DocInline, DocTable, DocText } from '../entities/document';

/**
 * Parses the Markdown subset the app supports: headings, paragraphs, nested bullet / numbered /
 * check lists, quotes, fenced code, tables, images, dividers and inline formatting.
 */
export function markdownToBlocks(markdown: string, idPrefix = 'b'): DocBlock[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  let nextId = 0;
  const block = (
    type: string,
    content?: DocBlock['content'],
    props: DocBlock['props'] = {},
  ): DocBlock => ({
    id: `${idPrefix}${nextId++}`,
    type,
    props,
    ...(content === undefined ? {} : { content }),
    children: [],
  });

  const root: DocBlock[] = [];
  /** Open list items by indentation, so deeper items become children of shallower ones. */
  let openItems: { indent: number; block: DocBlock }[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    root.push(block('paragraph', parseInline(paragraph.join(' '))));
    paragraph = [];
  };
  const add = (item: DocBlock) => {
    flushParagraph();
    openItems = [];
    root.push(item);
  };

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? '';
    const trimmed = line.trim();

    const fence = /^(\s*)(```+|~~~+)\s*([\w+#.-]*)/.exec(line);
    if (fence) {
      const [, indent = '', marker = '```', language = ''] = fence;
      const code: string[] = [];
      while (++index < lines.length && !(lines[index] ?? '').trim().startsWith(marker)) {
        const raw = lines[index] ?? '';
        code.push(raw.startsWith(indent) ? raw.slice(indent.length) : raw.trimStart());
      }
      const codeBlock = block('codeBlock', [text(code.join('\n'))], {
        language: language || 'text',
      });
      const parent = openItems.at(-1);
      if (parent && indent.length > parent.indent) parent.block.children.push(codeBlock);
      else add(codeBlock);
      continue;
    }

    if (trimmed === '') {
      flushParagraph();
      if (!/^\s+\S/.test(lines[index + 1] ?? '') && !LIST_ITEM.test(lines[index + 1] ?? '')) {
        openItems = [];
      }
      continue;
    }

    const heading = /^(#{1,6})\s+(.+?)\s*#*$/.exec(trimmed);
    if (heading && !/^\s/.test(line)) {
      add(
        block('heading', parseInline(heading[2] ?? ''), { level: Math.min(heading[1]!.length, 3) }),
      );
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      add(block('divider'));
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
      );
      continue;
    }

    if (trimmed.startsWith('|') && TABLE_DIVIDER.test((lines[index + 1] ?? '').trim())) {
      const rows: string[] = [trimmed];
      index++;
      while ((lines[index + 1] ?? '').trim().startsWith('|')) rows.push(lines[++index]!.trim());
      add(block('table', parseTable(rows)));
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quote = [trimmed.replace(/^>\s?/, '')];
      while ((lines[index + 1] ?? '').trim().startsWith('>')) {
        quote.push(lines[++index]!.trim().replace(/^>\s?/, ''));
      }
      add(block('quote', parseInline(quote.join(' ').trim())));
      continue;
    }

    const item = LIST_ITEM.exec(line);
    if (item) {
      flushParagraph();
      const [, indentText = '', marker = '-', checkbox, body = ''] = item;
      const indent = indentText.replace(/\t/g, '    ').length;
      const listBlock = checkbox
        ? block('checkListItem', parseInline(body), { checked: checkbox.toLowerCase() === '[x]' })
        : block(/\d/.test(marker) ? 'numberedListItem' : 'bulletListItem', parseInline(body));
      while (openItems.length > 0 && openItems.at(-1)!.indent >= indent) openItems.pop();
      const parent = openItems.at(-1);
      if (parent) parent.block.children.push(listBlock);
      else root.push(listBlock);
      openItems.push({ indent, block: listBlock });
      continue;
    }

    const openItem = openItems.at(-1);
    if (openItem && /^\s/.test(line) && Array.isArray(openItem.block.content)) {
      openItem.block.content.push(...parseInline(` ${trimmed}`));
      continue;
    }

    openItems = [];
    paragraph.push(trimmed);
  }
  flushParagraph();
  return root;
}

const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(?:(\[[ xX]\])\s+)?(.*)$/;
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

const INLINE =
  /(`+)(.+?)\1|\[([^\]]+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|(?<![\w*])\*([^\s*](?:[^*]*[^\s*])?)\*(?![\w*])|(?<!\w)_([^\s_](?:[^_]*[^\s_])?)_(?!\w)/;

/** Code gets no other formatting and is not part of links, because the editor cannot open that. */
function parseInline(source: string, styles: DocText['styles'] = {}): DocInline[] {
  const result: DocInline[] = [];
  let rest = source;
  while (rest) {
    const match = INLINE.exec(rest);
    if (!match) {
      result.push(text(unescape(rest), styles));
      break;
    }
    if (match.index > 0) result.push(text(unescape(rest.slice(0, match.index)), styles));
    const [whole, , code, label, href, bold, boldAlt, strike, italic, italicAlt] = match;
    if (code !== undefined) {
      result.push(text(code, { code: true }));
    } else if (label !== undefined && href !== undefined) {
      const content = parseInline(label, styles).filter((item) => item.type === 'text');
      result.push({
        type: 'link',
        href,
        content: content.map((item) => (item.styles.code ? text(item.text, styles) : item)),
      });
    } else if ((bold ?? boldAlt) !== undefined) {
      result.push(...parseInline((bold ?? boldAlt)!, { ...styles, bold: true }));
    } else if (strike !== undefined) {
      result.push(...parseInline(strike, { ...styles, strike: true }));
    } else {
      result.push(...parseInline((italic ?? italicAlt)!, { ...styles, italic: true }));
    }
    rest = rest.slice(match.index + whole.length);
  }
  return result;
}

const unescape = (value: string): string => value.replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, '$1');
