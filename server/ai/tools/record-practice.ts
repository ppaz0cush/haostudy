import { z } from '@hono/zod-openapi';
import { newResult } from '../../practice/results';
import { newResultSchema } from '../../practice/schema';
import { edit } from '../../shared/edit';
import { ofRecord, placed, together } from '../../shared/steps';
import { defineChange } from '../tool';
import { MOST_AT_ONCE } from './saving';

export const recordPracticeTool = defineChange({
  name: 'record_practice',
  title: 'Record practice',
  description: `Notes how well the user has just known concepts, up to ${MOST_AT_ONCE} in one step: no, partly or good. Only use it when he has asked you to record it, and only for what he has answered in this conversation. He decides the rating, not you: compare his answer with the page, say what you think, and ask him.

It counts as practiced now, and decides what comes again when: no tomorrow, partly in 3 days, good in a week. What was recorded before can be read (list_records with \`kind\` results), but not changed. What he did not remember, he writes himself into "Missed" in the app. Only Tech has practice.`,
  effect: 'changes',
  about: 'practiceResults',
  input: z.strictObject({
    results: z
      .array(
        z.strictObject({
          conceptId: z.string().meta({ description: 'The id of the concept' }),
          ...newResultSchema.shape,
        }),
      )
      .min(1)
      .max(MOST_AT_ONCE)
      .meta({ description: 'Each concept that he has answered, with how well he knew it' }),
  }),
  covers: ['POST /concepts/{id}/results'],
  run({ editor }, { results }) {
    const { load, change } = together(
      results.map(({ conceptId, rating }, index) =>
        placed(`results.${index}`, () => ofRecord(newResult(conceptId, rating))),
      ),
    );
    return edit(editor, {
      load,
      change: (copy) => ({
        recorded: change(copy).map((saved) => {
          const { version: _, ...result } = saved;
          return result;
        }),
      }),
    });
  },
});
