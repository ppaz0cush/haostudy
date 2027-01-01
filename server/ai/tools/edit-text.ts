import { z } from '@hono/zod-openapi';
import { conceptOfLink, isEmptyDocument, type DocBlock } from '@/domain';
import {
  blockRemoval,
  blockReplacement,
  textAddition,
  textEdit,
  textReplacement,
  type TextChange,
} from '../../documents/documents';
import { comparedBlocks } from '../../documents/parts';
import { questionBlock } from '../../documents/questions';
import {
  COLOR_NAMES,
  newTextSchema,
  replacementSchema,
  type NewText,
} from '../../documents/schema';
import { ApiError } from '../../http/errors';
import { findAllPublic } from '../../public/links';
import { edit } from '../../shared/edit';
import { within } from '../../shared/steps';
import { PATHS, urlOf } from '../addresses';
import { READ_BY_OTHERS } from '../things/knowledge';
import { defineChange } from '../tool';
import { aboutLinks, MOST_CHARACTERS, requireShortEnough, withNotes } from './saving';

const MOST_CHANGES = 50;
/** Enough to go on with. The rest can be read. */
const MOST_NAMED = 100;

const textChange = z.strictObject({
  action: z
    .enum(['add_at_end', 'add_at_start', 'add_after', 'replace', 'remove', 'replace_everything'])
    .meta({
      description:
        'add_after, replace and remove are about the block `blockId`. A block that is replaced keeps its id and what is nested below it; one that is removed takes that along. replace_everything is the whole text. Everything that replaces or removes needs `version`',
    }),
  blockId: z.string().optional().meta({ description: 'From read_text with format "parts"' }),
  markdown: newTextSchema.shape.markdown,
  blocks: z
    .string()
    .optional()
    .meta({
      description: `Instead of \`markdown\`, only for what Markdown cannot express: a list of blocks as JSON, in the form that read_text gives with format "blocks". A block with the id of an existing one takes its place and keeps what you leave out, such as its colors or \`children\`; "default" takes a color away, and [] what is nested. \`textColor\` and \`backgroundColor\`, in the \`styles\` of words and the \`props\` of blocks and table cells, are ${COLOR_NAMES}`,
    }),
  question: z.string().optional().meta({
    description:
      'Instead of `markdown`: the id of a concept that is shown here as a question about this page. That also makes the line "asks about" from it to this concept. Only in Tech',
  }),
  discardFormatting: replacementSchema.shape.discardFormatting,
});
type Given = z.output<typeof textChange>;

export const editTextTool = defineChange({
  name: 'edit_text',
  title: 'Edit a text',
  description: `Changes the page of a concept (for a question, that is the answer): up to ${MOST_CHANGES} changes in one step with ${MOST_CHARACTERS} characters together, all of them or none. It also writes the first text of a page that is empty. A text consists of blocks: paragraphs, headings, points of lists, code and so on.

To add something, "add_at_end" needs nothing else. For everything in the middle, first read the text with read_text and format "parts": it has the id of each block and the \`version\`. Whatever replaces or removes something needs this version, once beside \`changes\`, so that nothing gets lost that the user has written meanwhile. The answer has the next one: with that, go on without reading again.

Change as little as possible: replace the one paragraph and not the whole text. These are the user's words, so do not correct or rephrase what he has not asked you to change, and add new knowledge where it belongs, in his language and style. With "replace_everything", everything that is not in your text disappears.

A note is a small text that he sees when he hovers: {==words==}{>>note<<} on some words, {>>note<<} at the end of a block on all of it. To add one, replace the block with the same text and the note in it. Keep the notes that are there.

You cannot draw. Offer Mermaid instead: a code block with \`\`\`mermaid and perhaps a name (\`\`\`mermaid Key rotation). He opens it with a click.

Some texts have formatting that Markdown cannot express, such as colors. A change that would destroy it is refused and says what to do. A drawing is a block as well: "remove" it only when he asks for exactly that. To put a question on a page, make the concept first, then send its id as \`question\`. An image has to be stored with upload_file first; one from another website becomes a link. To link to a concept, write [words](/concepts/<id>). The changes are made one after the other, and each sees the result of the ones before. The user can take everything back.`,
  effect: 'changes',
  input: z.strictObject({
    id: z.string().meta({ description: 'Of the concept, or of the text itself' }),
    version: z.string().optional().meta({
      description:
        'The `version` from read_text, `textVersion` from fetch, or the one from the last answer of edit_text. Needed to replace or remove something',
    }),
    changes: z
      .array(textChange)
      .min(1)
      .max(MOST_CHANGES)
      .meta({ description: 'What to do, one after the other and in one step' }),
  }),
  covers: [
    'PUT /documents/{id}',
    'POST /documents/{id}/blocks',
    'PUT /documents/{id}/blocks/{blockId}',
    'DELETE /documents/{id}/blocks/{blockId}',
  ],
  async run({ editor, origin, space }, { id, version: seen, changes }) {
    requireShortEnough(changes.flatMap(({ markdown, blocks }) => [markdown, blocks]));
    const { load, change } = textEdit(
      editor,
      id,
      changes.map((given, index) => {
        const place = `changes.${index}`;
        const { change: apply, ...rest } = within(place, () => toChange(given));
        return { ...rest, change: (current) => within(place, () => apply(current)) };
      }),
      { version: seen },
    );
    let pageOf: string | undefined;
    const answer = await edit(editor, {
      load,
      change: (copy) => {
        const { id: documentId, version, owner, before, after, linked } = change(copy);
        pageOf = owner?.id;
        const { written, removed } = comparedBlocks(before, after);
        const saved = {
          id: documentId,
          // As in `saveOne`: only for who knows what was there.
          version: seen !== undefined || isEmptyDocument(before) ? version : undefined,
          title: owner?.title,
          ...(owner && { url: urlOf({ origin, space }, PATHS.concept(owner.id)) }),
          written: name(written),
          removed: name(removed),
        };
        return withNotes(saved, aboutLinks(linked));
      },
    });
    const isPublic = pageOf && (await findAllPublic(editor.db, [pageOf])).size > 0;
    return isPublic ? { ...answer, isPublic: READ_BY_OTHERS } : answer;
  },
});

const name = (blocks: readonly DocBlock[]) => ({
  count: blocks.length,
  blocks: blocks.slice(0, MOST_NAMED).map(({ id, type }) => ({ id, type })),
});

function toChange({ action, blockId, discardFormatting, ...text }: Given): TextChange {
  switch (action) {
    case 'add_at_end':
      return textAddition(contentOf(text));
    case 'add_at_start':
      return textAddition({ ...contentOf(text), after: null });
    case 'add_after':
      return textAddition({ ...contentOf(text), after: needed(blockId) });
    case 'replace':
      return blockReplacement(needed(blockId), { ...contentOf(text), discardFormatting }, true);
    case 'remove':
      return blockRemoval(needed(blockId));
    case 'replace_everything':
      return textReplacement({ ...contentOf(text), discardFormatting }, true);
  }
}

function needed(blockId: string | undefined): string {
  if (blockId !== undefined) return blockId;
  throw new ApiError('bad_request', 'body.blockId: is needed, to say which block is meant');
}

/** Blocks contain blocks, which not every AI can be told about. So they come as text. */
function contentOf({
  markdown,
  blocks,
  question,
}: Pick<Given, 'markdown' | 'blocks' | 'question'>): NewText {
  if (question !== undefined && (markdown !== undefined || blocks !== undefined)) {
    throw new ApiError('bad_request', 'body.question: takes the place of `markdown` and `blocks`');
  }
  const { success, data, error } = newTextSchema.safeParse({
    ...(markdown !== undefined && { markdown }),
    ...(blocks !== undefined && { blocks: fromJson(blocks) }),
    ...(question !== undefined && { blocks: [questionBlock(conceptOfLink(question) ?? question)] }),
  });
  if (success) return data;
  const [issue] = error.issues;
  const path = ['body', ...(issue?.path ?? [])].join('.');
  throw new ApiError('bad_request', `${path}: ${issue?.message}`);
}

function fromJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError('bad_request', 'body.blocks: is not valid JSON');
  }
}
