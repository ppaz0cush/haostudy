import {
  attachmentIdFromUrl,
  BLOCK_KINDS,
  cellContent,
  DRAWING_BLOCK,
  fitsRule,
  isTable,
  propertiesOf,
  TEXT_STYLES,
  withFittingColumns,
  type DocBlock,
  type DocInline,
  type DocTable,
  type DocText,
  type Id,
} from '@/domain';
import { conceptMeant, publicNote, type LinkFor } from './links';

/*
 * What strangers get of a text. This is a list of what is sent and not of what is left out: a kind of block, a property or a style that the app gets one day stays at home
 * until somebody has decided about it here. `text.test.ts` asks for that.
 */

const COLORS = ['textColor', 'backgroundColor'] as const;
const WORDS = [...COLORS, 'textAlignment'] as const;
const FILE = ['backgroundColor', 'url', 'caption'] as const;
const PICTURE = [...FILE, 'textAlignment', 'previewWidth'] as const;

/** The properties of each kind of block that are sent. Every kind has its note as well. */
export const PUBLIC_BLOCKS: Readonly<Record<string, readonly string[]>> = {
  paragraph: WORDS,
  heading: [...WORDS, 'level', 'isToggleable'],
  bulletListItem: WORDS,
  numberedListItem: [...WORDS, 'start'],
  checkListItem: [...WORDS, 'checked'],
  toggleListItem: WORDS,
  quote: COLORS,
  callout: ['kind'],
  codeBlock: ['language'],
  table: ['textColor'],
  divider: [],
  image: PICTURE,
  video: PICTURE,
  audio: FILE,
  file: [...FILE, 'name'],
  drawing: ['drawingId', 'caption', 'width'],
  question: ['href'],
  mermaid: ['code', 'name'],
  // Only a place: each block in them goes through this list as well.
  columnList: [],
  column: ['width'],
};

/** What is known about and never sent, with the reason. */
export const KEPT_BACK: Readonly<Record<string, string>> = {
  'image name': 'The page does not show what the file is called',
  'video name': 'The page does not show what the file is called',
  'audio name': 'The page does not show what the file is called',
};

/** As for the blocks: `note` is sent with the links that strangers can follow. */
export const PUBLIC_STYLES = [
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  ...COLORS,
  'note',
] as const satisfies readonly (keyof typeof TEXT_STYLES)[];

const CELL_LOOK = {
  ...BLOCK_KINDS.paragraph!.props,
  colspan: 'number',
  rowspan: 'number',
} as const;

/** What a page has to know about everything beside it. */
export interface Surroundings {
  conceptId: Id;
  linkFor: LinkFor;
  /** The words of a question. Undefined when it does not exist any more. */
  titleOf: (conceptId: Id) => string | undefined;
}

export interface PublicText {
  blocks: DocBlock[];
  /** What the page shows, and nothing else may be asked for. */
  drawingIds: ReadonlySet<Id>;
  fileIds: ReadonlySet<Id>;
}

/** The path of the content of a file at the public address. */
const pathOfFile = (conceptId: Id, fileId: Id): string => `/${conceptId}/${fileId}`;

export function publicText(blocks: readonly DocBlock[], surroundings: Surroundings): PublicText {
  const { conceptId, linkFor, titleOf } = surroundings;
  const drawingIds = new Set<Id>();
  const fileIds = new Set<Id>();
  let count = 0;

  const look = (
    given: object | undefined,
    names: readonly string[],
    rules: Readonly<Record<string, Parameters<typeof fitsRule>[1]>>,
  ): DocBlock['props'] => {
    const values = (given ?? {}) as DocBlock['props'];
    return Object.fromEntries(
      names.flatMap((name) => {
        const value = values[name];
        const isSent = value !== undefined && rules[name] && fitsRule(value, rules[name]);
        if (!isSent) return [];
        return [[name, name === 'note' ? publicNote(String(value), linkFor) : value]];
      }),
    );
  };
  const words = ({ text, styles }: DocText): DocText => ({
    type: 'text',
    text,
    styles: look(styles, PUBLIC_STYLES, TEXT_STYLES),
  });
  const inline = (content: readonly DocInline[]): DocInline[] =>
    content.flatMap((item): DocInline[] => {
      if (item.type === 'text') return [words(item)];
      if (item.type !== 'link') return [];
      const pieces = item.content.map(words);
      const href = linkFor(item.href);
      return href === null ? pieces : [{ type: 'link', href, content: pieces }];
    });
  const table = ({ columnWidths, headerRows, headerCols, rows }: DocTable): DocTable => ({
    type: 'tableContent',
    ...(columnWidths && { columnWidths: columnWidths.map((width) => Number(width) || null) }),
    ...(headerRows && { headerRows }),
    ...(headerCols && { headerCols }),
    rows: rows.map(({ cells }) => ({
      cells: cells.map((cell) => ({
        type: 'tableCell',
        content: inline(cellContent(cell)),
        ...(!Array.isArray(cell) &&
          cell.props && {
            props: look(cell.props, Object.keys(CELL_LOOK), CELL_LOOK) as Record<string, string>,
          }),
      })),
    })),
  });
  /** What of its properties leads to something else. Null when nothing of the block is left then. */
  const resolve = (type: string, props: DocBlock['props']): DocBlock['props'] | null => {
    if (type === DRAWING_BLOCK) {
      if (!props.drawingId) return null;
      drawingIds.add(String(props.drawingId));
    }
    if (type === 'question') {
      const id = conceptMeant(String(props.href ?? ''));
      const text = id === null ? undefined : titleOf(id);
      // Without the answer. On a page, a question that was deleted says so, and that helps nobody else.
      return text === undefined
        ? null
        : { ...props, text, href: linkFor(String(props.href)) ?? '' };
    }
    if (props.url) {
      const fileId = attachmentIdFromUrl(String(props.url));
      if (fileId) fileIds.add(fileId);
      const url = fileId ? pathOfFile(conceptId, fileId) : urlFor(String(props.url), linkFor);
      return { ...props, url };
    }
    return props;
  };
  const visit = (block: DocBlock): DocBlock[] => {
    const names = Object.hasOwn(PUBLIC_BLOCKS, block.type) && PUBLIC_BLOCKS[block.type];
    const kind = BLOCK_KINDS[block.type];
    if (!names || !kind) return [];
    const props = resolve(block.type, look(block.props, [...names, 'note'], propertiesOf(kind)));
    if (!props) return [];
    const { content, children } = block;
    return [
      {
        // Only to tell them apart, also from those of other pages in the same browser.
        id: `${conceptId}:${++count}`,
        type: block.type,
        props,
        ...(isTable(content)
          ? { content: table(content) }
          : Array.isArray(content) && { content: inline(content) }),
        children: (children ?? []).flatMap(visit),
      },
    ];
  };
  // A column in which nothing is for strangers is none.
  const sent = [...withFittingColumns(blocks.flatMap(visit))];
  return { blocks: sent, drawingIds, fileIds };
}

/** A picture can also be in the address itself. */
const urlFor = (url: string, linkFor: LinkFor): string =>
  url.startsWith('data:image/') ? url : (linkFor(url) ?? '');
