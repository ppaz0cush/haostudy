import { ownFieldIn, TYPE_FIELD_ID, type Choice, type Field, type Id } from '@/domain';
import { ApiError } from '../http/errors';

/** What the user has given a name: fields, types and choices. Programs can say the id or the name, because a name is what the user says. */
export interface KnownNames {
  fields: ReadonlyMap<Id, Field>;
  choices: ReadonlyMap<Id, Choice>;
}

const fold = (name: string): string => name.trim().normalize().toLowerCase();

/** The one that is meant. `place` tells the caller which part of a request is wrong. */
function find<T extends { id: Id; name: string }>(
  given: string,
  all: readonly T[],
  place: string,
  what: string,
): T {
  const known = all.find(({ id }) => id === given.trim());
  if (known) return known;
  const named = all.filter(({ name }) => fold(name) === fold(given));
  if (named.length === 1) return named[0]!;
  const offered = (named.length > 1 ? named : all)
    .slice(0, 30)
    .map(({ id, name }) => `${name} (${id})`);
  throw new ApiError(
    'inconsistent',
    named.length > 1
      ? `${place}: several are called "${given}", so send the id of the one that is meant: ${offered.join(', ')}`
      : `${place}: there is no ${what} "${given}". ${offered.length > 0 ? `There are: ${offered.join(', ')}` : 'There are none yet'}. GET /fields lists all`,
  );
}

const choicesIn = ({ choices }: KnownNames, fieldId: Id): Choice[] =>
  [...choices.values()].filter((choice) => choice.fieldId === fieldId);

export const findChoice = (
  known: KnownNames,
  fieldId: Id,
  given: string,
  place: string,
): Choice =>
  find(given, choicesIn(known, fieldId), place, fieldId === TYPE_FIELD_ID ? 'type' : 'choice');

/** One that the user has made. The type is none of them, because every concept has it. */
export const findOwnField = ({ fields }: KnownNames, given: string, place: string): Field =>
  find(
    given,
    [...fields.values()].filter(({ id }) => id !== TYPE_FIELD_ID),
    place,
    'field of the user',
  );

/** A choice as an answer names it: by its name, unless another one of its field has the same. */
export function nameOfChoice(known: KnownNames, { id, fieldId, name }: Choice): string {
  const same = choicesIn(known, fieldId).filter((other) => fold(other.name) === fold(name));
  return same.length > 1 ? id : name;
}

/** How programs name a field of the user wherever ready-made ones can be as well: by its id, which cannot be mistaken for one of them. */
export const publicName = (name: string): string => ownFieldIn(name) ?? name;
