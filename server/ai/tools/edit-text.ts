import { z } from '@hono/zod-openapi';
import type { DocBlock } from '@/domain';
import {
  blockRemoval,
  blockReplacement,
  textAddition,
  textEdit,
  textReplacement,
  type TextChange,
} from '../../documents/documents';
import { newTextSchema, replacementSchema, type NewText } from '../../documents/schema';
import { ApiError } from '../../http/errors';
import { edit } from '../../shared/edit';
import { within } from '../../shared/steps';
import { PATHS } from '../addresses';
import { defineChange } from '../tool';
import { MOST_CHARACTERS, requireShortEnough } from './saving';

const MOST_CHANGES = 50;
/** Enough to go on with. The rest can be read. */
const MOST_NAMED = 100;

const textChange = z.strictObject({
  action: z
    .enum(['add_at_end', 'add_at_start', 'add_after', 'replace', 'remove', 'replace_everything'])
    .meta({
      description:
        'add_after, replace and remove are about the block `blockId`. A block that is replaced keeps its id and what is nested below it. replace_everything is the whole text and needs `version`',
    }),
  blockId: z.string().optional().meta({ description: 'From read_text with format "parts"' }),
  markdown: newTextSchema.shape.markdown,
  blocks: z.string().optional().meta({
    description:
      'Instead of `markdown`, only for what Markdown cannot express: a list of blocks as JSON, in the form that read_text gives with format "blocks". A block with the id of an existing one takes its place and keeps what you leave out',
  }),
  discardFormatting: replacementSchema.shape.discardFormatting,
});
type Given = z.output<typeof textChange>;

export const editTextTool = defineChange({
  name: 'edit_text',
  title: 'Edit a text',
  description: `Changes the text of a concept, or the answer to a question: up to ${MOST_CHANGES} changes in one step with ${MOST_CHARACTERS} characters together, all of them or none. It also writes the first text of something that has none. A text consists of blocks: paragraphs, headings, points of lists, code and so on.

To add something, "add_at_end" needs nothing else. For everything in the middle, first read the text with read_text and format "parts": it has the id of each block and the version. Send this \`version\` along, so that nothing is saved if the user has written something meanwhile.

Change as little as possible: replace the one paragraph and not the whole text. These are the user's words, so do not correct or rephrase what he has not asked you to change, and add new knowledge where it belongs, in his language and style. With "replace_everything", everything that is not in your text disappears.

Some texts have formatting that Markdown cannot express, such as colors or drawings. A change that would destroy it is refused and says what to do. The changes are made one after the other, and each sees the result of the ones before. The user can take everything back. What he has written while he practiced a question (attempts) can only be read.`,
  effect: 'changes',
  input: z.strictObject({
    id: z.string().meta({ description: 'Of the concept, the question or the text itself' }),
    version: z.string().optional().meta({ description: 'The version of the text that you read' }),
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
  run({ editor, origin }, { id, version: seen, changes }) {
    requireShortEnough(changes.flatMap(({ markdown, blocks }) => [markdown, blocks]));
    const { load, change } = textEdit(
      editor,
      id,
      changes.map((given, index) => {
        const place = `changes.${index}`;
        const { sent, isWholeText, change: apply } = within(place, () => toChange(given));
        return { sent, isWholeText, change: (before) => within(place, () => apply(before)) };
      }),
      seen,
    );
    return edit(editor, {
      load,
      change: (copy) => {
        const { id: documentId, version, owner, written, removed } = change(copy);
        const isReplaced = (old: DocBlock) => written.some((block) => block.id === old.id);
        return {
          id: documentId,
          version,
          title: owner?.title,
          ...((owner?.table === 'concepts' || owner?.table === 'questions') && {
            url: origin + PATHS[owner.table === 'concepts' ? 'concept' : 'question'](owner.id),
          }),
          written: name(written),
          removed: name(removed.filter((block) => !isReplaced(block))),
        };
      },
    });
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
      return blockReplacement(needed(blockId), { ...contentOf(text), discardFormatting });
    case 'remove':
      return blockRemoval(needed(blockId));
    case 'replace_everything':
      return textReplacement({ ...contentOf(text), discardFormatting });
  }
}

function needed(blockId: string | undefined): string {
  if (blockId !== undefined) return blockId;
  throw new ApiError('bad_request', 'body.blockId: is needed, to say which block is meant');
}

/** Blocks contain blocks, which not every AI can be told about. So they come as text. */
function contentOf({ markdown, blocks }: Pick<Given, 'markdown' | 'blocks'>): NewText {
  const { success, data, error } = newTextSchema.safeParse({
    ...(markdown !== undefined && { markdown }),
    ...(blocks !== undefined && { blocks: fromJson(blocks) }),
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
