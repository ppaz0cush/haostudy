import { z } from '@hono/zod-openapi';
import { formatField } from '../../documents/schema';
import { ApiError } from '../../http/errors';
import { NAMES, notFound } from '../../shared/references';
import { readAddress } from '../pages';
import { fitting, MAX_ANSWER, partOf, sizeOf } from '../size';
import { tableOf } from '../things';
import { hasText, documentOf } from '../things/thing';
import { defineTool } from '../tool';

const ROOM = MAX_ANSWER - 2_000;

/** One block can be larger than an answer. */
function withinRoom(block: { id?: string; type: string; markdown?: string }): object {
  if (sizeOf(block) <= ROOM) return block;
  const { id, type, markdown } = block;
  if (markdown === undefined) return { id, type, isTooLarge: 'Read it with `format` parts' };
  return { ...block, markdown: partOf(markdown, ROOM - 500).part, isCut: 'fetch has all of it' };
}

export const readTextTool = defineTool({
  name: 'read_text',
  title: 'Text in blocks',
  description: `The text of a concept, question (its answer), attempt or template in blocks: paragraphs, headings, points of a list, tables, code, images and so on. Only for when you need the id of a block, to give the user the address of a passage (\`<url>#<id of the block>\`) or to change it with edit_text, which also needs the \`version\`. To read, use fetch, which is shorter.

Parts have the Markdown of each block, and \`depth\` when it is nested below the one before. Blocks are the original with colors, sizes and everything else that Markdown cannot say; \`isComplete\` false tells you where that is the case.`,
  effect: 'reads',
  input: z.strictObject({
    id: z.string().trim().min(1).max(2_000).meta({
      description: 'The id of the concept, question, attempt or template, or its address',
    }),
    format: z
      .enum(['parts', 'blocks'])
      .default('parts')
      .meta({ description: formatField.description }),
    offset: z.int().min(0).default(0).meta({
      description: 'How many blocks to skip. `next` of the answer goes on from there',
    }),
  }),
  covers: ['GET /documents/{id}'],
  async run({ env: { DB: db }, origin }, { id: given, format, offset }) {
    const id = readAddress(given, origin)?.id ?? given;
    const document = await documentOf(db, id, format);
    if (!document) {
      const table = await tableOf(db, id);
      if (!table) throw notFound('documents', id);
      if (!hasText(table)) {
        throw new ApiError(
          'bad_request',
          `A ${NAMES[table]} has no text with blocks. fetch reads it`,
        );
      }
    }
    const all = document?.[format] ?? [];
    const kept = fitting(all.slice(offset).map(withinRoom), ROOM);
    const end = offset + kept.length;
    return {
      owner: document?.owner ?? null,
      version: document?.version ?? null,
      updatedAt: document?.updatedAt ?? null,
      [format]: kept,
      total: all.length,
      next: end < all.length ? end : null,
    };
  },
});
