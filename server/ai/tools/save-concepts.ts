import { z } from '@hono/zod-openapi';
import { conceptChange, newConcept } from '../../concepts/concepts';
import { conceptChangeSchema, newConceptSchema, REFUSED_FIELDS } from '../../concepts/schema';
import { edit } from '../../shared/edit';
import { placed, together } from '../../shared/steps';
import { PATHS, urlOf } from '../addresses';
import { defineChange } from '../tool';
import {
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

const markdown = firstText('The text of its page. For a question, this is the answer');
const fieldsOfNew = newConceptSchema.omit({ document: true }).extend({ markdown });
const concept = z.strictObject(
  { ...which, ...conceptChangeSchema.shape, markdown },
  REFUSED_FIELDS,
);

export const saveConceptsTool = defineChange({
  name: 'save_concepts',
  title: 'Save concepts',
  description: `Creates concepts or changes some that exist, up to ${MOST_AT_ONCE} in one step with ${MOST_CHARACTERS} characters in all texts together: all of them or none. Everything is a concept, also a question, a wiki and a template: \`type\` says which.

Without \`id\` it is a new one, which needs a \`title\`. Search first, because it may exist already: no two concepts share a name, whatever their type, and a second one is refused with the id of the first. Then extend that one, or ask the user for another name. What is called in two ways ("Kubernetes" and "K8s") is one concept with \`otherNames\`. An idea is one thing with a short name as one says it ("Consumer group"); its page begins with one or two sentences that say what it is. For a question, the title is the question and \`markdown\` is the answer. Give it the topics that fit (get_overview lists them), and only the nearest ones. Leave out the priority and the fields of the user unless he has said them. A wiki can begin with the headings of a template: list_records with \`type\` ["template"].

With \`id\`, only what you send changes; everything else stays, also the page. Lists such as \`topicIds\` are replaced as a whole, and \`fields\` only for the fields that you name: read the concept first (fetch), keep what is there, and send its \`version\` along. The answer has the next version, for another change. Do not improve words of the user that he has not asked you to change.

To change the page of a concept that exists, use edit_text. Only the user sets the status, and only he makes lines and drawings: tell him how a new concept relates to others, and how you would say the line.`,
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
    requireShortEnough(concepts.flatMap((it) => [it.title, it.markdown]));
    requireOnce('concepts', concepts);
    const notes: string[] = [];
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
      load,
      change(copy) {
        const saved = change(copy).map(({ id, version, title, type }, index) => ({
          id,
          version,
          title,
          type,
          isNew: concepts[index]?.id === undefined,
          url: urlOf({ origin, space }, PATHS.concept(id)),
        }));
        return withNotes({ concepts: saved }, notes);
      },
    });
  },
});
