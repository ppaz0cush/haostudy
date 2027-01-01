import {
  blocksToMarkdown,
  CALLOUT_BLOCK,
  MERMAID_BLOCK,
  cellContent,
  COLUMN,
  COLUMN_LIST,
  DRAWING_BLOCK,
  isTable,
  onOneLine,
  withFittingColumns,
  type DocBlock,
  type DocInline,
  type DocText,
} from '@/domain';
import type { Addresses, Item, Page } from './page.ts';

export function pageToMarkdown(
  { title, facts, text, blocks, lists }: Page,
  addresses: Addresses,
): string {
  const plain = (value: string) => blocksToMarkdown([paragraph([textItem(value)])]).trim();
  const writeItem = (item: Item) => {
    const { url } = item;
    const content = item.text.replaceAll(/\s*\n\s*/g, ' ');
    const address = url === undefined ? null : addresses.resolve(url);
    return address ? `[${plain(content || url!)}](${address})` : plain(content);
  };
  const parts = [
    `# ${plain(onOneLine(title)) || 'Untitled'}`,
    facts
      .filter(({ items }) => items.length > 0)
      .map(({ name, items }) => `- ${plain(onOneLine(name))}: ${items.map(writeItem).join(', ')}`)
      .join('\n'),
    plain(text),
    blocks.length > 0
      ? blocksToMarkdown(prepare(withFittingColumns(blocks), addresses)).trim()
      : '',
    ...lists
      .filter(({ text: about, items }) => about || items.length > 0)
      .map(({ title: heading, text: about, items }) =>
        [
          `## ${plain(onOneLine(heading))}`,
          plain(about),
          items.map((item) => `- ${writeItem(item)}`).join('\n'),
        ]
          .filter(Boolean)
          .join('\n\n'),
      ),
  ];
  return `${parts.filter(Boolean).join('\n\n')}\n`;
}

const paragraph = (content: DocInline[]): DocBlock => ({
  id: '',
  type: 'paragraph',
  props: {},
  content,
  children: [],
});

/**
 * Programs that show Markdown take what looks like a tag for one, so that `List<String>` would become `List`. They also
 * join lines that do not end with two blanks.
 */
const textItem = (text: string, styles: DocText['styles'] = {}): DocText => ({
  type: 'text',
  text: styles.code
    ? text
    : text
        .replaceAll(/&(?=#?\w+;)/g, '&amp;')
        .replaceAll(/<(?=[a-z/!?])/gi, '&lt;')
        .replaceAll(/\r?\n/g, '  \n'),
  styles: styles.note ? { ...styles, note: inMarkdown(styles.note) } : styles,
});

const inMarkdown = (note: string): string =>
  note.replaceAll(/&(?=#?\w+;)/g, '&amp;').replaceAll(/<(?=[a-z/!?])/gi, '&lt;');

/** Only what is expressed in another way is listed here. The rest is written as it is. */
const FILES = ['image', 'video', 'audio', 'file'];
const PLAIN = [
  'paragraph',
  'heading',
  'quote',
  'table',
  'divider',
  'bulletListItem',
  'numberedListItem',
  'checkListItem',
  'toggleListItem',
  CALLOUT_BLOCK,
];

const AS_THEY_ARE: readonly string[] = ['codeBlock', MERMAID_BLOCK, COLUMN_LIST, COLUMN];

/** Lets a document refer to the files and pages of the backup, and says what Markdown cannot show. */
function prepare(blocks: readonly DocBlock[], addresses: Addresses): DocBlock[] {
  const items = (content: readonly DocInline[]): DocInline[] =>
    content.flatMap((item): DocInline[] => {
      if (item.type === 'text') return [textItem(item.text, item.styles)];
      const inner = items(item.content ?? []) as DocText[];
      if (item.type === 'link') {
        return [{ ...item, href: addresses.resolve(item.href) ?? item.href, content: inner }];
      }
      return [textItem(`“${(item as { type: string }).type}” `), ...inner];
    });
  const contentOf = ({ content }: DocBlock): Pick<DocBlock, 'content'> => {
    if (!content) return {};
    if (!isTable(content)) return { content: items(content) };
    const rows = content.rows.map(({ cells }) => ({
      cells: cells.map((cell) => items(cellContent(cell))),
    }));
    return { content: { ...content, rows } };
  };
  return blocks.flatMap((block): DocBlock[] => {
    const { type, props } = block;
    const children = prepare(block.children, addresses);
    if (AS_THEY_ARE.includes(type)) return [{ ...block, children }];
    if (PLAIN.includes(type)) return [{ ...block, ...contentOf(block), children }];
    if (FILES.includes(type)) {
      const url = String(props.url ?? '');
      if (!url) return children;
      return [{ ...block, props: { ...props, url: addresses.resolve(url) ?? url }, children }];
    }
    if (type === DRAWING_BLOCK) {
      const { picture, text, notes } = addresses.drawing(String(props.drawingId ?? ''));
      const caption = String(props.caption || 'Drawing');
      return [
        picture
          ? {
              ...block,
              type: 'image',
              props: { note: props.note, url: picture, caption },
              children: [],
            }
          : paragraph([textItem(`${caption} (without a picture): ${text}`)]),
        ...notes.map(({ on, note }) => ({
          ...paragraph([textItem(on || 'Without words', { note })]),
          type: 'bulletListItem',
        })),
        ...children,
      ];
    }
    if (type === 'question') {
      const href = String(props.href ?? '');
      const name = textItem(addresses.title(href));
      const address = addresses.resolve(href);
      return [
        paragraph(address ? [{ type: 'link', href: address, content: [name] }] : [name]),
        ...children,
      ];
    }
    const note = textItem(`“${type}” is not known to the version that made this page: `);
    const { content } = contentOf(block);
    return [
      isTable(content) ? paragraph([note]) : paragraph([note, ...(content ?? [])]),
      ...(isTable(content) ? [{ ...block, type: 'table', content, children: [] }] : []),
      ...(props.caption ? [paragraph([textItem(String(props.caption))])] : []),
      ...children,
    ];
  });
}
