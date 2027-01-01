import type { Id } from './entities/common';
import type { Concept } from './entities/concept';
import type { Choice, Field, FieldValue } from './entities/field';

/** How a field that the user has made is called where fields have names: in columns, sorting, filters, merging, and the history. */
const OWN = 'field:';
export const nameOfField = (fieldId: Id): string => OWN + fieldId;
/** Null for a ready-made one. */
export const ownFieldIn = (name: string): Id | null =>
  name.startsWith(OWN) ? name.slice(OWN.length) : null;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Whether it is a day of the calendar, as it is stored: “2027-01-31”. */
export const isDay = (text: unknown): text is string =>
  typeof text === 'string' && DAY.test(text) && !Number.isNaN(Date.parse(`${text}T00:00:00Z`));

type Choices = Pick<ReadonlyMap<Id, Choice>, 'get'>;

/**
 * What a concept has in a field, and undefined if it has nothing. Always ask this and not `values`, which can have what was deleted: choices that do not exist are left out, and
 * so is a value of another kind.
 */
export function valueOf(
  { values }: Pick<Concept, 'values'>,
  { id, holds }: Pick<Field, 'id' | 'holds'>,
  choices: Choices,
): FieldValue | undefined {
  const value = values[id];
  if (value === undefined || value === '') return undefined;
  switch (holds) {
    case 'choices': {
      const existing = Array.isArray(value)
        ? (value as readonly Id[]).filter((choice) => choices.get(choice)?.fieldId === id)
        : [];
      return existing.length > 0 ? existing : undefined;
    }
    case 'number':
      return typeof value === 'number' ? value : undefined;
    case 'date':
      return isDay(value) ? value : undefined;
    case 'text':
      return typeof value === 'string' ? value : undefined;
  }
}

/** Whether a field can have this value. An empty one is none (`isEmptyValue`). */
export function fitsField(
  { id, holds, isMultiple }: Pick<Field, 'id' | 'holds' | 'isMultiple'>,
  value: FieldValue,
  choices: Choices,
): boolean {
  switch (holds) {
    case 'choices':
      return (
        Array.isArray(value) &&
        (isMultiple || value.length <= 1) &&
        new Set(value).size === value.length &&
        value.every((choice: Id) => choices.get(choice)?.fieldId === id)
      );
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'date':
      return isDay(value);
    case 'text':
      return typeof value === 'string';
  }
}

/** Nothing empty is ever stored: whatever has no value is not in `values`. */
export const isEmptyValue = (value: unknown): boolean =>
  value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);

type Fields = Record<string, unknown>;

/**
 * A record with each field of the user as a property of its own, “field:<id>”, instead of all of them in `values`. Whatever compares two states of a record goes by this: merging, undoing,
 * and putting earlier values back. So a change of one field leaves the others alone.
 */
export function spreadValues(record: object): Fields {
  const { values, ...others } = record as Partial<Pick<Concept, 'values'>>;
  if (!values) return { ...record };
  const own = Object.entries(values).map(([id, value]) => [nameOfField(id), value]);
  return { ...others, ...Object.fromEntries(own) };
}

/** The other way round: what to write into `record`, so that it has these properties. What is empty goes. */
export function gatherValues<T extends object>(record: T, fields: Fields): Partial<T> {
  const others = Object.entries(fields).filter(([name]) => ownFieldIn(name) === null);
  if (others.length === Object.keys(fields).length) return fields as Partial<T>;
  const values: Fields = { ...(record as Partial<Pick<Concept, 'values'>>).values };
  for (const [name, value] of Object.entries(fields)) {
    const id = ownFieldIn(name);
    if (id === null) continue;
    if (isEmptyValue(value)) delete values[id];
    else values[id] = value;
  }
  return { ...Object.fromEntries(others), values } as object as Partial<T>;
}

/** A whole record that has nothing but these properties. `like` says whether records of its kind have fields of the user at all. */
export const gatherRecord = (like: object, fields: Fields): object =>
  'values' in like ? { values: {}, ...gatherValues({ values: {} }, fields) } : fields;

/** The names of the fields of the user among these properties. One that only the other state has was emptied. */
export const ownNamesIn = (fields: Fields): string[] =>
  Object.keys(fields).filter((name) => ownFieldIn(name) !== null);
