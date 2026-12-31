import { z } from '@hono/zod-openapi';
import { newQuestion, questionChange } from '../../questions/questions';
import { newQuestionSchema, questionChangeSchema } from '../../questions/schema';
import { edit } from '../../shared/edit';
import { withTitles } from '../../shared/same-title';
import { placed, together } from '../../shared/steps';
import { PATHS, urlOf } from '../addresses';
import { defineChange } from '../tool';
import {
  aboutTitles,
  firstText,
  MOST_AT_ONCE,
  MOST_CHARACTERS,
  requireOnce,
  requireShortEnough,
  saveOne,
  textFrom,
  which,
  withNotes,
} from './saving';

const answer = firstText('What the user should be able to say');
const fieldsOfNew = newQuestionSchema.omit({ answer: true }).extend({ answer });
const question = z.strictObject({ ...which, ...questionChangeSchema.shape, answer });

export const saveQuestionsTool = defineChange({
  name: 'save_questions',
  title: 'Save questions',
  description: `Creates questions that the user practices for interviews, or changes some that exist, up to ${MOST_AT_ONCE} in one step with ${MOST_CHARACTERS} characters in all texts together: all of them or none.

Without \`id\` it is a new question. Its title is the question itself, as an interviewer would ask it, and \`answer\` is what a good candidate would say: the point first, then the reasons, an example or code, and what is asked next. Search first, because the question may exist. Link the concepts that it is about (conceptIds) and its topics when they exist, so that the user finds it there; do not create concepts only for that. Leave out note, status and priority unless the user has said them.

With \`id\`, only the fields that you send change; everything else stays, also the answer. A note, or a list such as conceptIds, is replaced as a whole: read the question first (fetch), keep what is there, and send its \`version\` along. The answer has the next version, for another change. Do not improve words of the user that he has not asked you to change.

For other things: edit_text changes the answer to a question that exists (with the id of the question), and record_practice notes how well the user has just answered.`,
  effect: 'changes',
  input: z.strictObject({
    questions: z
      .array(question)
      .min(1)
      .max(MOST_AT_ONCE)
      .meta({ description: 'What to create or change, in one step' }),
  }),
  isOnlyForMain: true,
  ifWrong: 'Only the main workspace has questions, so this has no `workspace`',
  covers: ['POST /questions', 'PATCH /questions/{id}'],
  run({ editor, origin, space }, { questions }) {
    requireShortEnough(questions.flatMap((it) => [it.title, it.note, it.answer]));
    requireOnce('questions', questions);
    const notes: string[] = [];
    const titles = questions.flatMap(({ title = [] }) => title);
    const { load, change } = together(
      questions.map((given, index) =>
        placed(`questions.${index}`, () =>
          saveOne(
            given,
            {
              fields: fieldsOfNew,
              step: ({ answer: text, ...draft }) =>
                newQuestion({
                  ...draft,
                  answer: textFrom(text, `questions.${index}.answer`, notes),
                }),
            },
            { fields: questionChangeSchema, step: questionChange },
          ),
        ),
      ),
    );
    return edit(editor, {
      load: [...load, withTitles('questions', titles)],
      change(copy) {
        const saved = change(copy).map(({ id, version, title }, index) => ({
          id,
          version,
          title,
          isNew: questions[index]?.id === undefined,
          url: urlOf({ origin, space }, PATHS.question(id)),
        }));
        return withNotes({ questions: saved }, [
          ...notes,
          ...aboutTitles(copy, 'questions', titles),
        ]);
      },
    });
  },
});
