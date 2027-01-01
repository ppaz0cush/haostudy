import {
  CALLOUT_BLOCK,
  calloutOfSign,
  COLUMN,
  COLUMN_LIST,
  createId,
  DEFAULT_CALLOUT,
  isTextColor,
  MERMAID_BLOCK,
} from '@/domain';
import type { DocBlock, DocInline, DocText } from '@/domain';

/** Notion's own format. Only here, a folded part is something else than a point of a list. */
export const NOTION_TYPE = 'text/_notion-blocks-v3-production';

/** Text with its marks, such as `["now", [["b"], ["a", "https://…"]]]`. */
type NotionText = [text: string, marks?: [mark: string, value?: unknown][]][];

interface NotionBlock {
  id: string;
  type: string;
  properties?: Record<string, NotionText | undefined>;
  format?: Record<string, unknown>;
  content?: string[];
  parent_id?: string;
}

type Records = Record<string, { value?: NotionBlock } | undefined>;

/** Something is there that only Notion can show. The text that comes with it says more than an incomplete copy. */
class NotReadable extends Error {}

/** The blocks that were copied in Notion, or null when something among them has no equal here. */
export function readNotionBlocks(json: string): DocBlock[] | null {
  try {
    const { blocks } = JSON.parse(json) as {
      blocks: { blockId: string; blockSubtree?: { block?: Records } }[];
    };
    const result = blocks.flatMap(({ blockId, blockSubtree }) =>
      readBlock(blockId, blockSubtree?.block ?? {}),
    );
    return result.length > 0 ? result : null;
  } catch {
    // Notion may change its format whenever it wants to.
    return null;
  }
}

const HEADINGS = ['header', 'sub_header', 'sub_sub_header', 'header_4'];
const SAME_CONTENT: Readonly<Record<string, string>> = {
  text: 'paragraph',
  bulleted_list: 'bulletListItem',
  numbered_list: 'numberedListItem',
  toggle: 'toggleListItem',
  quote: 'quote',
};
const LINKED = ['bookmark', 'embed', 'video', 'file', 'pdf', 'audio'];

function readBlock(id: string, records: Records): DocBlock[] {
  const source = records[id]?.value;
  if (!source) throw new NotReadable();
  const { type, properties = {}, format = {}, content = [] } = source;
  const title = properties.title ?? [];
  const children = () => content.flatMap((child) => readBlock(child, records));
  const block = (
    kind: string,
    rest: Partial<Pick<DocBlock, 'content' | 'props' | 'children'>> = {},
  ): DocBlock[] => [{ id: createId('blk'), type: kind, props: {}, children: [], ...rest }];

  const same = SAME_CONTENT[type];
  if (same) return block(same, { content: readText(title), children: children() });
  if (HEADINGS.includes(type)) {
    const isToggleable = format.toggleable === true;
    const props = { level: HEADINGS.indexOf(type) + 1, ...(isToggleable && { isToggleable }) };
    return block('heading', { content: readText(title), props, children: children() });
  }
  if (LINKED.includes(type)) {
    const href = plain(properties.link ?? properties.source);
    if (!isWebAddress(href)) throw new NotReadable();
    const label = plain(properties.title ?? properties.caption) || href;
    return block('paragraph', { content: [{ type: 'link', href, content: [text(label)] }] });
  }
  switch (type) {
    case 'to_do': {
      const checked = plain(properties.checked) === 'Yes';
      return block('checkListItem', {
        content: readText(title),
        props: { checked },
        children: children(),
      });
    }
    case 'callout': {
      const sign = typeof format.page_icon === 'string' ? format.page_icon : '';
      const known = calloutOfSign(sign);
      const isOwnIcon = !sign || /[/.]/.test(sign);
      return block(CALLOUT_BLOCK, {
        content: [...(known || isOwnIcon ? [] : [text(`${sign} `)]), ...readText(title)],
        props: { kind: known ?? DEFAULT_CALLOUT },
        children: children(),
      });
    }
    case 'code': {
      const language = plain(properties.language).toLowerCase() || 'text';
      if (language === MERMAID_BLOCK) {
        return block(MERMAID_BLOCK, { props: { code: plain(title), name: '' } });
      }
      return block('codeBlock', { content: [text(plain(title))], props: { language } });
    }
    case 'equation':
      return block('codeBlock', { content: [text(plain(title))], props: { language: 'text' } });
    case 'divider':
      return block('divider');
    case 'image': {
      const url = plain(properties.source);
      if (!isWebAddress(url)) throw new NotReadable();
      return block('image', { props: { url, caption: plain(properties.caption) } });
    }
    case 'table':
      return block('table', { content: readTable(source, records) });
    case 'column_list':
      return block(COLUMN_LIST, { children: children() });
    case 'column': {
      const count = records[String(source.parent_id)]?.value?.content?.length ?? 0;
      const ratio = Number(format.column_ratio);
      return block(COLUMN, {
        props: { width: ratio > 0 && count > 0 ? ratio * count : 1 },
        children: children(),
      });
    }
    default:
      throw new NotReadable();
  }
}

function readTable(
  { format = {}, content = [] }: NotionBlock,
  records: Records,
): DocBlock['content'] {
  const columns = format.table_block_column_order as string[];
  return {
    type: 'tableContent',
    ...(format.table_block_column_header === true && { headerRows: 1 }),
    ...(format.table_block_row_header === true && { headerCols: 1 }),
    rows: content.map((id) => {
      const cells = records[id]?.value?.properties ?? {};
      return { cells: columns.map((column) => readText(cells[column] ?? [])) };
    }),
  };
}

const plain = (source: NotionText = []): string => source.map(([part]) => part).join('');
const text = (value: string, styles: DocText['styles'] = {}): DocText => ({
  type: 'text',
  text: value,
  styles,
});
const isWebAddress = (address: string): boolean => /^https?:\/\//.test(address);

function readText(source: NotionText): DocInline[] {
  return source.map(([part, marks = []]) => {
    const values = Object.fromEntries(marks.map(([mark, value]) => [mark, value ?? true]));
    // What stands for a person, a page or a date says nothing without Notion.
    if (part === '‣') throw new NotReadable();
    if (typeof values.e === 'string') return text(values.e, { code: true });
    if (values.c) return text(part, { code: true });
    const styles = {
      ...(values.b && { bold: true }),
      ...(values.i && { italic: true }),
      ...(values._ && { underline: true }),
      ...(values.s && { strike: true }),
      ...readColor(values.h),
    };
    const { a: href } = values;
    if (typeof href !== 'string') return text(part, styles);
    const address = href.startsWith('/') ? `https://www.notion.so${href}` : href;
    return { type: 'link', href: address, content: [text(part, styles)] };
  });
}

function readColor(value: unknown): DocText['styles'] {
  if (typeof value !== 'string') return {};
  // Notion writes “teal” for what it calls green.
  const [name = '', background] = value.replace('teal', 'green').split('_');
  if (!isTextColor(name)) return {};
  return background ? { backgroundColor: name } : { textColor: name };
}
