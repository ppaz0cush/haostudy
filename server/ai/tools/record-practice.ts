import { z } from '@hono/zod-openapi';
import { newReview } from '../../questions/reviews';
import { newReviewSchema } from '../../questions/schema';
import { edit } from '../../shared/edit';
import { ofRecord, placed, together } from '../../shared/steps';
import { defineChange } from '../tool';
import { MOST_AT_ONCE } from './saving';

export const recordPracticeTool = defineChange({
  name: 'record_practice',
  title: 'Record practice',
  description:
    'Notes how well the user has just answered questions, up to 50 in one step. Use it when you practice with him: ask the question without showing the answer, let him answer, compare it with the answer that is saved, and agree with him on the confidence. It counts as practiced now, and decides what he practices next. Never record something that he has not answered in this conversation. What was recorded before can be read, but not changed. When he says what he has missed or forgotten, first add that to the `note` of the question with save_questions, in a few words and together with what is there: he sees it the next time. Do this before you record, because that gives the question another `version`.',
  effect: 'changes',
  input: z.strictObject({
    answers: z
      .array(
        z.strictObject({
          questionId: z.string().meta({ description: 'The id of the question' }),
          ...newReviewSchema.shape,
        }),
      )
      .min(1)
      .max(MOST_AT_ONCE)
      .meta({ description: 'Each question that he has answered, with how well he knew it' }),
  }),
  isOnlyForMain: true,
  ifWrong: 'Only the main workspace has questions, so this has no `workspace`',
  covers: ['POST /questions/{id}/reviews'],
  run({ editor }, { answers }) {
    const { load, change } = together(
      answers.map(({ questionId, ...review }, index) =>
        placed(`answers.${index}`, () => ofRecord(newReview(questionId, review))),
      ),
    );
    return edit(editor, {
      load,
      // The version would also fit the question, whose note the AI may not have read.
      change: (copy) => ({ recorded: change(copy).map((it) => ({ ...it, version: undefined })) }),
    });
  },
});
