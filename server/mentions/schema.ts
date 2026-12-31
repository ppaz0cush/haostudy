import { z } from '@hono/zod-openapi';
import { named, pageOf, pageQuery } from '../http/schemas';

export const mentionQuery = z.strictObject({
  of: z.string().meta({
    description: 'The id of a concept or question',
    example: 'cpt_flash_sale',
  }),
  ...pageQuery,
});
export type MentionRequest = z.output<typeof mentionQuery>;

const mentionSchema = named(
  'Mention',
  z.object({
    type: z.enum(['concept', 'question', 'board']),
    id: z.string(),
    title: z.string(),
    archivedAt: z.string().nullable(),
    blockIds: z.array(z.string()).meta({
      description:
        'The blocks with the link, or with a mindmap that has it, in the order of the text. GET /documents/{id}?format=parts shows them. Empty for a board: there, a shape links to it',
    }),
  }),
  {
    type: 'question',
    id: 'qst_design_ticketmaster',
    title: 'Design Ticketmaster',
    archivedAt: null,
    blockIds: ['b_4f1c'],
  },
);
export const mentionPageSchema = pageOf(mentionSchema);
