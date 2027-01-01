import { z } from '@hono/zod-openapi';
import { BLOCK_KINDS, COLORS, FORMER_TEXT_COLORS } from '@/domain';
import { dates, named, versionField } from '../http/schemas';

/** What words, blocks and cells can have as `textColor` and `backgroundColor`. */
export const COLOR_NAMES = `${COLORS.join(', ')}; some texts still have ${FORMER_TEXT_COLORS.join(' or ')}, which stay as they are`;

/** `blocks.ts` checks the rest, because it depends on what the document contains already. */
const textOrTable = z.any().meta({
  type: ['array', 'object'],
  description: `Text is a list of {"type":"text","text":"…","styles":{…}} and {"type":"link","href":"…","content":[text, …]}. Styles are bold, italic, underline, strike and code (each true), textColor and backgroundColor (${COLOR_NAMES}), and note, which is what the user sees when he hovers over these words; code can only be combined with a note, and cannot be in a link. A table has {"type":"tableContent","headerRows":1,"rows":[{"cells":[[text, …], …]}, …]}; a cell with a color is {"type":"tableCell","content":[text, …],"props":{"backgroundColor":"green"}}, also with textColor. Divider, image, file, audio, video, drawing, question, mermaid, columnList and column have no content`,
});

const block = z
  .looseObject({
    id: z.string().min(1).optional().meta({
      description: 'Always there when you read. Leave it out for a new block',
    }),
    type: z
      .string()
      .min(1)
      .meta({
        description: `One of ${Object.keys(BLOCK_KINDS).join(', ')}. A document can contain others from a newer version of the app: they stay as they are, but you cannot add any`,
      }),
    props: z.record(z.string(), z.unknown()).optional().meta({
      description:
        'heading: level (1–6), isToggleable (true: what is nested below can be folded). callout, a box for a hint: kind (note, tip, important, warning, caution), its first paragraph is the content and everything else is nested. checkListItem: checked. codeBlock: language. numberedListItem: start. image, file, audio, video: url ("attachment:<file id>" for a stored file), name, caption, previewWidth. drawing: drawingId, caption, width. question, another concept that is shown here as a question about this one: href, its address (/concepts/<id>). A new one also makes the line "asks about" from it to this concept. mermaid, a diagram that is written as code, and shown as a label that opens it: code, and name, which can be empty. columnList, blocks beside each other: its children are two or more of column, and those have the blocks as children, but no columns. column: width, compared with the others (1 is the average). Only the user draws, so a drawing block names one that exists and is on no page. Everything with text: textColor and backgroundColor as in its words, textAlignment (left, center, right, justify). Every block: note, a small text on the whole block. A note is Markdown with lines, "- ", "1. ", bold, italic, code and links, and nothing else',
    }),
    content: textOrTable.optional(),
    get children() {
      return z.array(blockSchema).optional().openapi({
        description: 'Blocks nested below this one, such as the inner points of a list',
      });
    },
  })
  .meta({ description: 'A paragraph, a heading, a point of a list, an image and so on' });

/** What somebody has sent as a block. Nothing is certain about its content. */
export interface SentBlock {
  id?: string;
  type: string;
  props?: Record<string, unknown>;
  content?: unknown;
  children?: SentBlock[];
}

const blockSchema: z.ZodType<SentBlock, SentBlock> = named(
  'Block',
  block as never,
  {
    id: 'b7',
    type: 'heading',
    props: { level: 2 },
    content: [{ type: 'text', text: 'When to use it', styles: {} }],
    children: [],
  } as never,
);

export const formatField = z
  .enum(['markdown', 'parts', 'blocks', 'text'])
  .default('markdown')
  .meta({
    description:
      'markdown: everything in one text, for reading. parts: every block with its id and its Markdown, for changing some of them. blocks: the original with all formatting. text: only the words',
  });

export type Format = z.output<typeof formatField>;

const isComplete = z.boolean().meta({
  description:
    'False: there is something that Markdown cannot express, such as a color, underlined text or the width of an image. Writing the Markdown back would destroy it',
});

export const partSchema = named(
  'DocumentPart',
  z.object({
    id: z.string().meta({
      description: 'The id of the block: the `blockId` in addresses, and `after` when you insert',
    }),
    type: z.string(),
    depth: z.int().meta({
      description:
        '0, or more for a block that is nested below the one before it with a lower depth',
    }),
    markdown: z.string().meta({
      description:
        'Of this block alone, without what is nested below. A point of a numbered list begins with 1, or with the number that its list starts with',
    }),
    isComplete,
  }),
  { id: 'b7', type: 'heading', depth: 0, markdown: '## When to use it', isComplete: true },
);
export type Part = z.output<typeof partSchema>;

export const documentSchema = named(
  'Document',
  z
    .object({
      id: z.string(),
      version: versionField,
      owner: z
        .object({
          type: z.literal('concept'),
          id: z.string(),
          title: z.string(),
        })
        .nullable()
        .meta({
          description:
            'Whose text this is. Null when that was deleted; the text is kept until the user removes it',
        }),
      markdown: z.string().optional().meta({ description: 'For format=markdown' }),
      isComplete: isComplete.optional(),
      parts: z.array(partSchema).optional().meta({ description: 'For format=parts' }),
      blocks: z.array(blockSchema).optional().meta({ description: 'For format=blocks' }),
      text: z.string().optional().meta({ description: 'For format=text' }),
      ...dates,
    })
    .meta({
      description:
        'The text of the page of a concept; for a question, that is the answer. It is stored as blocks; Markdown is made from them for reading',
    }),
  {
    id: 'doc_cpt_cache_aside',
    version: '412-3f9a1c07',
    owner: { type: 'concept', id: 'cpt_cache_aside', title: 'Cache-aside' },
    markdown: '## When to use it\n\nWhen reads are **much** more frequent than writes.\n',
    isComplete: true,
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type DocumentAnswer = z.output<typeof documentSchema>;

const text = {
  markdown: z.string().optional().meta({
    description:
      'Headings (# to ######), lists (nested by indentation, "- [ ]" for tasks), tables, quotes, code blocks, links, bold, italic, strikethrough and code. Diagrams are written in Mermaid, as a code block with this language and a name behind it if they have one (```mermaid Key rotation): the user sees a label that opens the diagram. Images are ![caption](attachment:<file id>). Boxes for hints as at GitHub: "> [!NOTE]", also TIP, IMPORTANT, WARNING and CAUTION, with the text in the following lines that begin with ">". Folded parts: "<details>", "<summary>Title</summary>" and "</details>" on lines of their own, with an empty line before and after the content; "<summary><h2>Title</h2></summary>" for a heading. Columns beside each other: "<columns>", two or more times "<column>" and "</column>" with the blocks of this column between them, and "</columns>", each on a line of its own, with an empty line before and after the blocks; "<column width="1.5">" is wider than the others. No columns in columns. No other HTML. Words can have a note that is seen when hovering over them, {==words==}{>>note<<}, and a block as well, {>>note<<} at its end, or in the next line below a table, code or picture. A note has lines (<br> or real ones), "- ", "1. ", bold, italic, code and links. Keep the notes that are there',
  }),
  blocks: z.array(blockSchema).optional().meta({
    description: 'For everything that Markdown cannot express. Send either this or `markdown`',
  }),
};
const isEither = ({ markdown, blocks }: { markdown?: unknown; blocks?: unknown }) =>
  (markdown === undefined) !== (blocks === undefined);
const EITHER = 'needs either "markdown" or "blocks"';

/** The first text of something new. */
export const newTextSchema = named('NewText', z.strictObject(text).refine(isEither, EITHER), {
  markdown: 'Read from the cache first.\n\n## When to use it\n\n- Many more reads than writes',
});
export type NewText = z.output<typeof newTextSchema>;

const discardFormatting = z.boolean().optional().meta({
  description:
    'Only if the user wants it: true replaces text although a note or a drawing is missing in the new one, or, with `markdown`, although it has formatting that Markdown cannot express. That is lost then',
});

export const replacementSchema = named(
  'TextReplacement',
  z.strictObject({ ...text, discardFormatting }).refine(isEither, EITHER),
  { markdown: 'When reads are **much** more frequent than writes.' },
);
export type Replacement = z.output<typeof replacementSchema>;

export const additionSchema = named(
  'TextAddition',
  z
    .strictObject({
      ...text,
      after: z.string().nullable().optional().meta({
        description:
          'The id of the block to insert after, on the same level. Null: at the beginning. Without it: at the end',
      }),
    })
    .refine(isEither, EITHER),
  { after: 'b7', markdown: 'When reads are **much** more frequent than writes.' },
);
export type Addition = z.output<typeof additionSchema>;

export const documentChangeSchema = named(
  'DocumentChange',
  z.object({
    id: z.string().meta({ description: 'The id of the document' }),
    version: versionField,
    written: z.array(partSchema).meta({ description: 'The blocks that were written, with ids' }),
    removed: z.array(blockSchema).meta({
      description:
        'What was there before, in full. To take the change back, delete what was written and send these blocks to the same place',
    }),
  }),
  {
    id: 'doc_cpt_cache_aside',
    version: '413-3f9a1c07',
    written: [
      {
        id: 'b7',
        type: 'paragraph',
        depth: 0,
        markdown: 'When reads are **much** more frequent than writes.',
        isComplete: true,
      },
    ],
    removed: [],
  },
);
export type DocumentChange = z.output<typeof documentChangeSchema>;
