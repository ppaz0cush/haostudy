import { z } from '@hono/zod-openapi';
import { conceptChange, newConcept } from '../../concepts/concepts';
import { conceptChangeSchema, newConceptSchema } from '../../concepts/schema';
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

const markdown = firstText('Its text: everything that is more than one or two sentences');
const fieldsOfNew = newConceptSchema.omit({ document: true }).extend({ markdown });
const concept = z.strictObject({ ...which, ...conceptChangeSchema.shape, markdown });

export const saveConceptsTool = defineChange({
  name: 'save_concepts',
  title: 'Save concepts',
  description: `Creates concepts or changes some that exist, up to ${MOST_AT_ONCE} in one step with ${MOST_CHARACTERS} characters in all texts together: all of them or none.

Without \`id\` it is a new concept, which needs a title. Search first, because every concept should exist only once. One concept is one idea: a short title as one says it ("Consumer group"), a description of one or two sentences that says what it is, and everything else in \`markdown\`. Give it the topics that fit (get_overview lists them). Leave out status and priority unless the user has said them.

With \`id\`, only the fields that you send change; everything else stays, also its text. A list such as topicIds is replaced as a whole, so read the concept first (fetch). Do not improve words of the user that he has not asked you to change.

For other things: edit_text changes the text of a concept that exists, save_connections connects concepts, and create_graph creates several concepts with their connections and a board in one step, which is better for a whole subject.`,
  effect: 'changes',
  input: z.strictObject({
    concepts: z
      .array(concept)
      .min(1)
      .max(MOST_AT_ONCE)
      .meta({ description: 'What to create or change, in one step' }),
  }),
  covers: ['POST /concepts', 'PATCH /concepts/{id}'],
  run({ editor, origin }, { concepts }) {
    requireShortEnough(concepts.flatMap((it) => [it.title, it.description, it.markdown]));
    const { load, change } = together(
      concepts.map((given, index) =>
        placed(`concepts.${index}`, () =>
          saveOne(
            given,
            {
              fields: fieldsOfNew,
              step: ({ markdown: text, ...draft }) =>
                newConcept({ ...draft, document: textFrom(text) }),
            },
            { fields: conceptChangeSchema, step: conceptChange },
          ),
        ),
      ),
    );
    return edit(editor, {
      load,
      change: (copy) => ({
        concepts: change(copy).map(({ id, version, title }, index) => ({
          id,
          version,
          title,
          isNew: concepts[index]?.id === undefined,
          url: origin + PATHS.concept(id),
        })),
      }),
    });
  },
});
