import { z } from '@hono/zod-openapi';
import {
  isDay,
  setValue,
  valueOf,
  type Concept,
  type Field,
  type FieldValue,
  type Id,
} from '@/domain';
import { ApiError } from '../http/errors';
import { within } from '../shared/steps';
import type { WorkingCopy } from '../shared/working-copy';
import { findChoice, findOwnField, nameOfChoice, type KnownNames } from './names';

/** Always a list of texts, whatever the field holds, because not every AI understands a choice between types. */
const value = z.array(z.string()).max(100).meta({
  description:
    'For choices, the names or ids of all that it has. Otherwise one text: what it says, a number such as "3.5", or a day such as "2027-01-31". An empty list takes the value away',
});

export const valuesField = z
  .array(
    z.strictObject({
      field: z.string().min(1).meta({ description: 'The id or the name of a field of the user' }),
      value,
    }),
  )
  .max(50)
  .meta({
    description:
      'Values in the fields that the user has made. Only the fields that are sent change. GET /fields lists all with their choices',
  });
export type GivenValues = z.output<typeof valuesField>;

export const valuesAnswer = z
  .array(z.object({ field: z.string(), name: z.string(), value: z.array(z.string()) }))
  .meta({
    description:
      'What it has in the fields of the user: the id of the field, its name, and the value, which are the names for choices. A field without a value is not in it',
  });

/** What a concept has in the fields of the user, in their order, with names instead of ids. */
export const toValues = (
  concept: Pick<Concept, 'values'>,
  known: KnownNames,
): z.output<typeof valuesAnswer> =>
  [...known.fields.values()]
    .toSorted((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    .flatMap((field) => {
      const found = valueOf(concept, field, known.choices);
      if (found === undefined) return [];
      const texts =
        typeof found === 'object'
          ? found.map((id) => nameOfChoice(known, known.choices.get(id)!))
          : [String(found)];
      return [{ field: field.id, name: field.name, value: texts }];
    });

function toValue(
  { id, name, holds, isMultiple }: Field,
  given: readonly string[],
  known: KnownNames,
): FieldValue | undefined {
  const texts = given.filter((text) => text.trim() !== '');
  const [text] = texts;
  if (text === undefined) return undefined;
  if (texts.length > 1 && !isMultiple) {
    throw new ApiError('bad_request', `body.value: "${name}" has only one value`);
  }
  switch (holds) {
    case 'choices':
      return [...new Set(texts.map((one) => findChoice(known, id, one, 'body.value').id))];
    case 'number': {
      const number = Number(text);
      if (Number.isFinite(number)) return number;
      throw new ApiError('bad_request', `body.value: "${name}" holds a number, such as "3.5"`);
    }
    case 'date':
      if (isDay(text.trim())) return text.trim();
      throw new ApiError('bad_request', `body.value: "${name}" holds a day, such as "2027-01-31"`);
    case 'text':
      return text;
  }
}

/** What these values are in the records, by the ids of their fields. Undefined takes one away. `list` is where they are in the request. */
export const readValues = (
  given: GivenValues,
  known: KnownNames,
  list = 'fields',
): [fieldId: Id, value: FieldValue | undefined][] =>
  given.map(({ field: named, value: texts }, index) =>
    within(`body.${list}.${index}`, () => {
      const field = findOwnField(known, named, 'body.field');
      return [field.id, toValue(field, texts, known)];
    }),
  );

/** Gives a concept these values. Its fields and choices have to be loaded. */
export function writeValues(copy: WorkingCopy, conceptId: Id, given: GivenValues = []): void {
  for (const [fieldId, next] of readValues(given, namesIn(copy))) {
    setValue(copy, [conceptId], fieldId, next);
  }
}

export const namesIn = (copy: WorkingCopy): KnownNames => ({
  fields: new Map(copy.list('fields').map((field) => [field.id, field])),
  choices: new Map(copy.list('choices').map((choice) => [choice.id, choice])),
});
