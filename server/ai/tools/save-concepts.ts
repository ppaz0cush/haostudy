import { z } from '@hono/zod-openapi';
import { conceptChange, newConcept } from '../../concepts/concepts';
import { conceptChangeSchema, newConceptSchema } from '../../concepts/schema';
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

const markdown = firstText('Its text: everything that is more than one or two sentences');
const fieldsOfNew = newConceptSchema.omit({ document: true }).extend({ markdown });
const concept = z.strictObject({ ...which, ...conceptChangeSchema.shape, markdown });

export const saveConceptsTool = defineChange({
  name: 'save_concepts',
  title: 'Save concepts',
  description: `Creates concepts or changes some that exist, up to ${MOST_AT_ONCE} in one step with ${MOST_CHARACTERS} characters in all texts together: all of them or none.

Without \`id\` it is a new concept, which needs a title. Search first, because every concept should exist only once. One concept is one idea: a short title as one says it ("Consumer group"), a description of one or two sentences that says what it is, and everything else in \`markdown\`. Give it the topics that fit (get_overview lists them). Leave out status and priority unless the user has said them.

With \`id\`, only the fields that you send change; everything else stays, also its text. A description, or a list such as topicIds, is replaced as a whole: read the concept first (fetch), keep what is there, and send its \`version\` along. The answer has the next version, for another change. Do not improve words of the user that he has not asked you to change.

To change the text of a concept that exists, use edit_text. A new concept is connected with nothing and on no board: the user does that himself, because he learns by it. So tell him what it belongs to, and how you would say the connection.`,
  effect: 'changes',
  input: z.strictObject({
    concepts: z
      .array(concept)
      .min(1)
      .max(MOST_AT_ONCE)
      .meta({ description: 'What to create or change, in one step' }),
  }),
  covers: ['POST /concepts', 'PATCH /concepts/{id}'],
  run({ editor, origin, space }, { concepts }) {
    requireShortEnough(concepts.flatMap((it) => [it.title, it.description, it.markdown]));
    requireOnce('concepts', concepts);
    const notes: string[] = [];
    const titles = concepts.flatMap(({ title = [] }) => title);
    const { load, change } = together(
      concepts.map((given, index) =>
        placed(`concepts.${index}`, () =>
          saveOne(
            given,
            {
              fields: fieldsOfNew,
              step: ({ markdown: text, ...draft }) =>
                newConcept({
                  ...draft,
                  document: textFrom(text, `concepts.${index}.markdown`, notes),
                }),
            },
            { fields: conceptChangeSchema, step: conceptChange },
          ),
        ),
      ),
    );
    return edit(editor, {
      load: [...load, withTitles('concepts', titles)],
      change(copy) {
        const saved = change(copy).map(({ id, version, title }, index) => ({
          id,
          version,
          title,
          isNew: concepts[index]?.id === undefined,
          url: urlOf({ origin, space }, PATHS.concept(id)),
        }));
        return withNotes({ concepts: saved }, [...notes, ...aboutTitles(copy, 'concepts', titles)]);
      },
    });
  },
});
