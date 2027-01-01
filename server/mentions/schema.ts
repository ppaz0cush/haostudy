import { z } from '@hono/zod-openapi';
import { named, pageOf, pageQuery } from '../http/schemas';

export const mentionQuery = z.strictObject({
  of: z.string().meta({ description: 'The id of a concept', example: 'cpt_flash_sale' }),
  ...pageQuery,
});
export type MentionRequest = z.output<typeof mentionQuery>;

const mentionSchema = named(
  'Mention',
  z.object({
    id: z.string(),
    title: z.string(),
    blockIds: z.array(z.string()).meta({
      description:
        'The blocks of its page with the link, or with a drawing that has it, in the order of the text. GET /documents/{id}?format=parts shows them',
    }),
  }),
  { id: 'cpt_design_ticketmaster', title: 'Design Ticketmaster', blockIds: ['b_4f1c'] },
);
export const mentionPageSchema = pageOf(mentionSchema);
