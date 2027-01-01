import type { DocBlock } from '../entities/document';
import { CALLOUT_KINDS } from './callouts';
import { COLUMN, COLUMN_LIST } from './columns';

/** The type that a property needs, or the only values that it can have. */
type PropertyRule = 'text' | 'number' | 'boolean' | readonly (string | number)[];

export interface BlockKind {
  /** Code is plain text. Pictures and lines have no text at all. */
  content: 'inline' | 'plain' | 'table' | 'none';
  props: Readonly<Record<string, PropertyRule>>;
  /** A feature brings it to the editor: `src/features/documents/page-blocks.ts`. */
  isPluggedIn?: true;
}

const textAlignment = ['left', 'center', 'right', 'justify'] as const;
const colors = { textColor: 'text', backgroundColor: 'text' } as const;
const text = { ...colors, textAlignment } as const;
const file = { backgroundColor: 'text', url: 'text', name: 'text', caption: 'text' } as const;
const picture = { ...file, textAlignment, previewWidth: 'number' } as const;

/** What this version of the app can edit. A test compares it with the editor. */
export const BLOCK_KINDS: Readonly<Record<string, BlockKind>> = {
  paragraph: { content: 'inline', props: text },
  heading: {
    content: 'inline',
    props: { ...text, level: [1, 2, 3, 4, 5, 6], isToggleable: 'boolean' },
  },
  bulletListItem: { content: 'inline', props: text },
  numberedListItem: { content: 'inline', props: { ...text, start: 'number' } },
  checkListItem: { content: 'inline', props: { ...text, checked: 'boolean' } },
  toggleListItem: { content: 'inline', props: text },
  quote: { content: 'inline', props: colors },
  callout: { content: 'inline', props: { kind: CALLOUT_KINDS } },
  codeBlock: { content: 'plain', props: { language: 'text' } },
  table: { content: 'table', props: { textColor: 'text' } },
  [COLUMN_LIST]: { content: 'none', props: {} },
  // How wide it is, compared with the others: 1 is the average.
  [COLUMN]: { content: 'none', props: { width: 'number' } },
  divider: { content: 'none', props: {} },
  image: { content: 'none', props: picture },
  video: { content: 'none', props: picture },
  audio: { content: 'none', props: file },
  file: { content: 'none', props: file },
  drawing: { content: 'none', props: { drawingId: 'text', caption: 'text', width: 'number' } },
  question: { content: 'none', props: { href: 'text' }, isPluggedIn: true },
  mermaid: { content: 'none', props: { code: 'text', name: 'text' }, isPluggedIn: true },
};

/** What every block can have, whatever it is. A table says this only of its own properties, and not of its cells. */
const ON_EVERY_BLOCK = { note: 'text' } as const satisfies BlockKind['props'];

/** The properties that a kind of block can have. */
export const propertiesOf = (kind: BlockKind): BlockKind['props'] => ({
  ...kind.props,
  ...ON_EVERY_BLOCK,
});

/** Whether the user can close it, so that only its first line is left. */
export const isFoldable = ({ type, props }: Pick<DocBlock, 'type' | 'props'>): boolean =>
  type === 'toggleListItem' || (type === 'heading' && props.isToggleable === true);

export const INLINE_KINDS = ['text', 'link'] as const;

/** What the parts of a document consist of. The editor leaves out everything else when it saves. */
export const PART_FIELDS = {
  block: ['id', 'type', 'props', 'content', 'children'],
  text: ['type', 'text', 'styles'],
  link: ['type', 'href', 'content'],
  table: ['type', 'columnWidths', 'headerRows', 'headerCols', 'rows'],
  row: ['cells'],
  cell: ['type', 'props', 'content'],
  cellProps: ['colspan', 'rowspan', 'textColor', 'backgroundColor', 'textAlignment'],
} as const;

export const TEXT_STYLES = {
  bold: 'boolean',
  italic: 'boolean',
  underline: 'boolean',
  strike: 'boolean',
  code: 'boolean',
  textColor: 'text',
  backgroundColor: 'text',
  note: 'text',
} as const satisfies Record<string, PropertyRule>;

export const fitsRule = (value: unknown, rule: PropertyRule): boolean => {
  if (rule === 'text') return typeof value === 'string';
  if (rule === 'number' || rule === 'boolean') return typeof value === rule;
  return rule.some((allowed) => allowed === value);
};
