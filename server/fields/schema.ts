import { z } from '@hono/zod-openapi';
import { COLORS, FIELD_HOLDS, type Choice } from '@/domain';
import { dates, named, pageOf, versionField } from '../http/schemas';
import type { Complete, Found } from '../shared/selection';

const name = z.string().trim().min(1);
const order = z.number().meta({
  description:
    'Its place among the others, lowest first. Decimals are fine, so 2.5 puts it between 2 and 3',
});
const color = z.enum(COLORS).meta({ description: 'How the app shows it' });
const choiceName = name.meta({
  description: 'Short, such as "hard". Each name is there once in a field',
});

const holds = z.enum(FIELD_HOLDS).meta({
  description:
    'What its values are: choices from a list, a text, a number, or a day. It can never be changed, because the concepts have values of this kind',
});
const isMultiple = z.boolean().meta({
  description: 'Only for choices: whether a concept can have several of them. Never changes either',
});
const fieldName = name.meta({ description: 'What the column is called, such as "Difficulty"' });

const choiceSchema = z.object({
  id: z.string(),
  version: versionField,
  name: choiceName,
  color,
  order,
});

export const fieldSchema = named(
  'Field',
  z
    .object({
      id: z.string(),
      version: versionField,
      name: fieldName,
      holds,
      isMultiple,
      order,
      choices: z.array(choiceSchema).meta({
        description: 'In the order in which the user sees them. Empty if it holds something else',
      }),
      ...dates,
    })
    .meta({
      description:
        'Something that is noted about every concept, shown as a column. The user can have as many as he likes. The choices of the field "fld_type" are the types of concepts',
    }),
  {
    id: 'fld_difficulty',
    version: '412-3f9a1c07',
    name: 'Difficulty',
    holds: 'choices',
    isMultiple: false,
    order: 1,
    choices: [
      { id: 'cho_easy', version: '412-3f9a1c07', name: 'easy', color: 'green', order: 0 },
      { id: 'cho_hard', version: '412-3f9a1c07', name: 'hard', color: 'red', order: 1 },
    ],
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type FieldAnswer = z.output<typeof fieldSchema>;
export const fieldPageSchema = pageOf(fieldSchema);

const changeOfChoice = z
  .strictObject({
    id: z.string().optional().meta({
      description: 'Of a choice that exists, to change it. Without it, it is a new one',
    }),
    name: choiceName.optional().meta({ description: 'Needed for a new one' }),
    color: color.optional(),
    order: order.optional(),
  })
  .meta({ description: 'A new choice, or a change of one that exists' });
export type ChoiceChange = z.output<typeof changeOfChoice>;

const choices = z.array(changeOfChoice).max(100).meta({
  description:
    'Choices to add, and with their `id` to change. All others stay. DELETE /choices/{id} deletes one',
});

export const newFieldSchema = named(
  'NewField',
  z.strictObject({
    name: fieldName,
    holds,
    isMultiple: isMultiple.optional(),
    choices: choices.optional(),
    order: order.optional(),
    tableViewId: z.string().optional().meta({
      description:
        'A table view that shows it as a column from now on. No other one does: each table view has its own columns',
    }),
  }),
  { name: 'Difficulty', holds: 'choices', choices: [{ name: 'easy', color: 'green' }] },
);
export type NewField = z.output<typeof newFieldSchema>;

export const fieldChangeSchema = named(
  'FieldChange',
  z
    .strictObject({ name: fieldName, choices, order })
    .partial()
    .meta({ description: 'Only what is sent changes' }),
  { choices: [{ name: 'very hard', color: 'purple' }] },
);
export type FieldChange = z.output<typeof fieldChangeSchema>;

const toChoice = ({ version, value }: Found<'choices'>) =>
  ({
    id: value.id,
    version,
    name: value.name,
    color: value.color,
    order: value.order,
  }) satisfies Complete<'choices', 'fieldId' | 'createdAt' | 'updatedAt'>;

const inOrder = (
  { value: a }: { value: Choice },
  { value: b }: { value: Choice },
): number => a.order - b.order || a.name.localeCompare(b.name);

/** `choices` can have those of other fields as well. */
export const toField = (
  { version, value }: Found<'fields'>,
  allChoices: readonly Found<'choices'>[],
): FieldAnswer => {
  const { id, name: itsName, createdAt, updatedAt } = value;
  return {
    id,
    version,
    name: itsName,
    holds: value.holds,
    isMultiple: value.isMultiple,
    order: value.order,
    choices: allChoices
      .filter(({ value: choice }) => choice.fieldId === id)
      .toSorted(inOrder)
      .map(toChoice),
    createdAt,
    updatedAt,
  } satisfies Complete<'fields'>;
};
