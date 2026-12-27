import { z } from '@hono/zod-openapi';
import { newQuestion, questionChange } from '../../questions/questions';
import { newQuestionSchema, questionChangeSchema } from '../../questions/schema';
import { edit } from '../../shared/edit';
import { placed, together } from '../../shared/steps';
import { PATHS } from '../addresses';
import { defineChange } from '../tool';
import {
  firstText,
  MOST_AT_ONCE,
  MOST_CHARACTERS,
  requireShortEnough,
  saveOne,
  textFrom,
  which,
} from './saving';

const answer = firstText('What the user should be able to say');
const fieldsOfNew = newQuestionSchema.omit({ answer: true }).extend({ answer });
const question = z.strictObject({ ...which, ...questionChangeSchema.shape, answer });

export const saveQuestionsTool = defineChange({
  name: 'save_questions',
  title: 'Save questions',
  description: `Creates questions that the user practices for interviews, or changes some that exist, up to ${MOST_AT_ONCE} in one step with ${MOST_CHARACTERS} characters in all texts together: all of them or none.

Without \`id\` it is a new question. Its title is the question itself, as an interviewer would ask it, and \`answer\` is what a good candidate would say: the point first, then the reasons, an example or code, and what is asked next. Search first, because the question may exist. Link the concepts that it is about (conceptIds) and its topics when they exist, so that the user finds it there; do not create concepts only for that. Leave out note, status and priority unless the user has said them.

With \`id\`, only the fields that you send change; everything else stays, also the answer. A list such as conceptIds is replaced as a whole, so read the question first (fetch). Do not improve words of the user that he has not asked you to change.

For other things: edit_text changes the answer to a question that exists (with the id of the question), and record_practice notes how well the user has just answered.`,
  effect: 'changes',
  input: z.strictObject({
    questions: z
      .array(question)
      .min(1)
      .max(MOST_AT_ONCE)
      .meta({ description: 'What to create or change, in one step' }),
  }),
  covers: ['POST /questions', 'PATCH /questions/{id}'],
  run({ editor, origin }, { questions }) {
    requireShortEnough(questions.flatMap((it) => [it.title, it.note, it.answer]));
    const { load, change } = together(
      questions.map((given, index) =>
        placed(`questions.${index}`, () =>
          saveOne(
            given,
            {
              fields: fieldsOfNew,
              step: ({ answer: text, ...draft }) =>
                newQuestion({ ...draft, answer: textFrom(text) }),
            },
            { fields: questionChangeSchema, step: questionChange },
          ),
        ),
      ),
    );
    return edit(editor, {
      load,
      change: (copy) => ({
        questions: change(copy).map(({ id, version, title }, index) => ({
          id,
          version,
          title,
          isNew: questions[index]?.id === undefined,
          url: origin + PATHS.question(id),
        })),
      }),
    });
  },
});
