import { z } from '@hono/zod-openapi';
import { newResult, resultChange } from '../../practice/results';
import { newResultSchema, resultChangeSchema } from '../../practice/schema';
import { edit } from '../../shared/edit';
import { ofRecord, placed, together } from '../../shared/steps';
import { defineChange } from '../tool';
import { MOST_AT_ONCE, requireOnce, saveOne, which } from './saving';

const { rating, practicedAt } = newResultSchema.shape;
const forConcept = newResultSchema.extend({ conceptId: z.string() });

export const recordPracticeTool = defineChange({
  name: 'record_practice',
  title: 'Record practice',
  description: `Notes how well the user has known concepts, up to ${MOST_AT_ONCE} in one step: no, partly or good. Only use it when he has asked you to record it. He decides the rating, not you: compare his answer with the page, say what you think, and ask him.

With \`conceptId\` it is a new result. It counts as practiced now, and decides what comes again when: no tomorrow, partly in 3 days, good in a week. \`practicedAt\` is only for what he has practiced earlier than now.

With the \`id\` of a result, it corrects that one, when he says that it was wrong: the rating, or when it was. Only the last result of a concept can be corrected (list_records with \`kind\` results has them). To take a result back as if it had never been, use delete_records.

What he did not remember is \`missed\` of the concept (save_concepts). Only Tech has practice.`,
  effect: 'changes',
  about: 'practiceResults',
  input: z.strictObject({
    results: z
      .array(
        z.strictObject({
          ...which,
          id: z.string().optional().meta({
            description: 'Of a result to correct. None: it is a new one, of `conceptId`',
          }),
          conceptId: z.string().optional().meta({
            description: 'The id of the concept that he has practiced. Needed for a new result',
          }),
          rating: rating.optional(),
          practicedAt,
        }),
      )
      .min(1)
      .max(MOST_AT_ONCE)
      .meta({ description: 'Each concept that he has answered, with how well he knew it' }),
  }),
  covers: ['POST /concepts/{id}/results', 'PATCH /results/{id}'],
  run({ editor }, { results }) {
    requireOnce('results', results);
    const { load, change } = together(
      results.map((given, index) =>
        placed(`results.${index}`, () =>
          saveOne(
            given,
            {
              fields: forConcept,
              step: ({ conceptId, ...draft }) => ofRecord(newResult(conceptId, draft)),
            },
            { fields: resultChangeSchema, step: resultChange },
          ),
        ),
      ),
    );
    return edit(editor, { load, change: (copy) => ({ recorded: change(copy) }) });
  },
});
