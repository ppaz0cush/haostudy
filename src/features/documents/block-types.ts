import {
  AudioLines,
  ChevronsDownUp,
  Code,
  File,
  Heading,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  Image,
  List,
  ListOrdered,
  Minus,
  Network,
  Pilcrow,
  Smile,
  SquareCheck,
  Table,
  TextQuote,
  Video,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { CALLOUT_BLOCK, CALLOUT_KINDS, DIAGRAM_BLOCK } from '@/domain';
import { OFFERED_DRAWINGS } from '@/features/drawings';
import { IS_NEW } from '@/shared/config/space';
import { CALLOUT_LOOK } from './callout-look';

/** Something that the "/" menu offers. */
export interface BlockType {
  label: string;
  icon: LucideIcon;
  type: string;
  props?: Readonly<Record<string, string | number | boolean>>;
  /** What to type at the beginning of a line to get the same, or a few words about it. */
  hint?: string;
  /** Other names by which somebody could look for it. */
  aliases: readonly string[];
}

export interface BlockGroup {
  name: string;
  types: readonly BlockType[];
}

const FOLDING = ['toggle', 'fold', 'collapse', 'collapsible', 'details', 'accordion', 'hide'];

const TEXT: readonly BlockType[] = [
  {
    label: 'Text',
    icon: Pilcrow,
    type: 'paragraph',
    aliases: ['paragraph', 'plain', 'normal', 'p'],
  },
  heading(Heading1, 1, 'title'),
  heading(Heading2, 2, 'section'),
  heading(Heading3, 3, 'subsection'),
  {
    label: 'Bulleted list',
    icon: List,
    type: 'bulletListItem',
    hint: '-',
    aliases: ['bullet', 'points', 'unordered', 'ul', 'li'],
  },
  {
    label: 'Numbered list',
    icon: ListOrdered,
    type: 'numberedListItem',
    hint: '1.',
    aliases: ['number', 'ordered', 'steps', 'ol', 'li'],
  },
  {
    label: 'To-do list',
    icon: SquareCheck,
    type: 'checkListItem',
    hint: '[]',
    aliases: ['todo', 'to do', 'task', 'check', 'checkbox', 'checklist'],
  },
];

const PARTS: readonly BlockType[] = [
  {
    label: 'Toggle',
    icon: ChevronsDownUp,
    type: 'toggleListItem',
    hint: 'Fold and open',
    aliases: [...FOLDING, 'expand', 'spoiler', 'solution', 'list'],
  },
  {
    label: 'Callout',
    icon: CALLOUT_LOOK.note.icon,
    type: CALLOUT_BLOCK,
    hint: 'Box for a hint',
    aliases: ['hint', 'box', 'info', 'admonition', 'alert', 'highlight', 'panel'],
  },
  {
    label: 'Code',
    icon: Code,
    type: 'codeBlock',
    hint: '```',
    aliases: ['snippet', 'pre', 'program', 'sql', 'json', 'api'],
  },
  {
    label: 'Table',
    icon: Table,
    type: 'table',
    aliases: ['grid', 'columns', 'rows', 'comparison'],
  },
  {
    label: 'Quote',
    icon: TextQuote,
    type: 'quote',
    hint: '>',
    aliases: ['blockquote', 'citation', 'excerpt'],
  },
  {
    label: 'Divider',
    icon: Minus,
    type: 'divider',
    hint: '---',
    aliases: ['line', 'separator', 'horizontal rule', 'hr', 'break'],
  },
];

/** In the text, it is a drawing like any other. */
export const MINDMAP = 'mindmap';

const DIAGRAM: BlockType = {
  label: 'Diagram',
  icon: Workflow,
  type: DIAGRAM_BLOCK,
  hint: 'With layers and notes',
  aliases: ['layers', 'boxes', 'levels', 'drawing'],
};

/** One kind of drawing. Its format says which one a new one is. */
export const NEW_DRAWING = 'newDrawing';

const DRAWINGS: readonly BlockType[] = IS_NEW
  ? OFFERED_DRAWINGS.map(({ label, icon, format, aliases }) => ({
      label,
      icon,
      type: NEW_DRAWING,
      props: { format },
      aliases: [...aliases, 'drawing'],
    }))
  : [
      DIAGRAM,
      {
        label: 'Mindmap',
        icon: Network,
        type: MINDMAP,
        hint: 'Branches and concepts',
        aliases: ['mind map', 'brainstorm', 'tree', 'branches', 'xmind', 'ideas'],
      },
    ];

const MEDIA: readonly BlockType[] = [
  ...DRAWINGS,
  {
    label: 'Image',
    icon: Image,
    type: 'image',
    aliases: ['picture', 'photo', 'screenshot', 'upload', 'png', 'img'],
  },
  {
    label: 'File',
    icon: File,
    type: 'file',
    aliases: ['attachment', 'upload', 'document', 'pdf', 'embed'],
  },
  { label: 'Video', icon: Video, type: 'video', aliases: ['film', 'mp4', 'upload', 'media'] },
  {
    label: 'Audio',
    icon: AudioLines,
    type: 'audio',
    aliases: ['sound', 'mp3', 'recording', 'upload', 'media'],
  },
];

const FOLDABLE_HEADINGS: readonly BlockType[] = ([1, 2, 3] as const).map((level) => ({
  label: `Toggle heading ${level}`,
  icon: Heading,
  type: 'heading',
  props: { level, isToggleable: true },
  hint: level === 1 ? 'Fold a section' : undefined,
  aliases: [...FOLDING, `h${level}`, 'section'],
}));

const SMALL_HEADINGS: readonly BlockType[] = [
  heading(Heading4, 4),
  heading(Heading5, 5),
  heading(Heading6, 6),
];

export const EMOJI = 'emoji';

export const BLOCK_GROUPS: readonly BlockGroup[] = [
  { name: 'Text', types: TEXT },
  { name: 'Blocks', types: PARTS },
  { name: 'Media', types: MEDIA },
  {
    name: 'More',
    types: [
      ...FOLDABLE_HEADINGS,
      ...SMALL_HEADINGS,
      { label: 'Emoji', icon: Smile, type: EMOJI, hint: ':', aliases: ['smiley', 'emoticon'] },
    ],
  },
];

/** Each kind of callout. Only somebody who looks for one sees them, because the whole menu is long enough. */
const CALLOUTS: readonly BlockType[] = CALLOUT_KINDS.map((kind) => ({
  label: CALLOUT_LOOK[kind].label,
  icon: CALLOUT_LOOK[kind].icon,
  type: CALLOUT_BLOCK,
  props: { kind },
  hint: CALLOUT_LOOK[kind].meaning,
  aliases: ['callout', ...CALLOUT_LOOK[kind].otherNames],
}));

/** What a line of text can become without losing its words. */
export const TEXT_TYPES: readonly BlockType[] = [
  ...TEXT,
  ...PARTS.filter(({ type }) => ['toggleListItem', CALLOUT_BLOCK, 'quote'].includes(type)),
  ...FOLDABLE_HEADINGS,
  ...SMALL_HEADINGS,
];

/** The best first: names before other names, and beginnings before what is in the middle of a word. */
export function findBlockTypes(query: string, templates: readonly BlockType[] = []): BlockType[] {
  const wanted = query.trim().toLowerCase();
  const rankOf = ({ label, aliases }: BlockType): number => {
    const name = label.toLowerCase();
    if (name.startsWith(wanted)) return 0;
    if (name.includes(` ${wanted}`)) return 1;
    if (aliases.some((alias) => alias === wanted)) return 2;
    if (aliases.some((alias) => alias.startsWith(wanted))) return 3;
    return name.includes(wanted) || aliases.some((alias) => alias.includes(wanted)) ? 4 : 5;
  };
  return [...BLOCK_GROUPS.flatMap(({ types }) => types), ...CALLOUTS, ...templates]
    .map((type) => ({ type, rank: rankOf(type) }))
    .filter(({ rank }) => rank < 5)
    .toSorted((a, b) => a.rank - b.rank)
    .map(({ type }) => type);
}

function heading(icon: LucideIcon, level: number, ...others: string[]): BlockType {
  return {
    label: `Heading ${level}`,
    icon,
    type: 'heading',
    props: { level, isToggleable: false },
    hint: '#'.repeat(level),
    aliases: [`h${level}`, `heading${level}`, ...others],
  };
}
