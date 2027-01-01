import {
  PERMANENT_IDS,
  TYPE_FIELD_ID,
  type Choice,
  type Field,
  type FieldValue,
  type Id,
} from '../entities';
import { fitsField, isEmptyValue, nameOfField } from '../field-values';
import { createId, nowIso } from '../ids';
import { isSame } from '../same';
import type { Tx } from '../transaction';
import { lastPlace } from './ordering';

/** `shownIn` is the table view in which the user makes it, which is the only one that shows it. */
export function createField(
  tx: Tx,
  { name, holds, isMultiple = false }: Pick<Field, 'name' | 'holds'> & Partial<Field>,
  { shownIn }: { shownIn?: Id } = {},
): Field {
  const now = nowIso();
  const field: Field = {
    id: createId('fld'),
    name: name.trim(),
    holds,
    isMultiple: holds === 'choices' && isMultiple,
    order: lastPlace(tx.list('fields')),
    createdAt: now,
    updatedAt: now,
  };
  tx.put('fields', field);
  const view = shownIn && tx.get('tableViews', shownIn);
  if (view) {
    tx.update('tableViews', view.id, {
      columns: [...view.columns, nameOfField(field.id)],
      updatedAt: now,
    });
  }
  return field;
}

/** What it holds never changes, because the concepts have values of that kind. */
export function updateField(tx: Tx, id: Id, patch: Partial<Pick<Field, 'name' | 'order'>>): void {
  tx.update('fields', id, { ...patch, updatedAt: nowIso() });
}

/** Also deletes its choices. The concepts keep their values, which nobody sees any more, so that everything is there again when it comes back. False for the type. */
export function deleteField(tx: Tx, id: Id): boolean {
  if (PERMANENT_IDS.includes(id)) return false;
  for (const choice of tx.list('choices')) {
    if (choice.fieldId === id) tx.remove('choices', choice.id);
  }
  tx.remove('fields', id);
  return true;
}

/** Those of a field, in their order. */
export const choicesOf = (choices: Iterable<Choice>, fieldId: Id): Choice[] =>
  [...choices]
    .filter((choice) => choice.fieldId === fieldId)
    .toSorted((a, b) => a.order - b.order || a.name.localeCompare(b.name));

/** Another value of a field with choices, or another type. Null when there is no such field. */
export function createChoice(
  tx: Tx,
  { fieldId, name, color = 'gray' }: Pick<Choice, 'fieldId' | 'name'> & Partial<Choice>,
): Choice | null {
  if (tx.get('fields', fieldId)?.holds !== 'choices') return null;
  const now = nowIso();
  const choice: Choice = {
    id: createId('cho'),
    fieldId,
    name: name.trim(),
    color,
    order: lastPlace(choicesOf(tx.list('choices'), fieldId)),
    createdAt: now,
    updatedAt: now,
  };
  tx.put('choices', choice);
  return choice;
}

export function updateChoice(
  tx: Tx,
  id: Id,
  patch: Partial<Pick<Choice, 'name' | 'color' | 'order'>>,
): void {
  tx.update('choices', id, { ...patch, updatedAt: nowIso() });
}

/** The concepts keep it, as with a field. Those of a type that is deleted have none then. False for the types that the app needs. */
export function deleteChoice(tx: Tx, id: Id): boolean {
  if (PERMANENT_IDS.includes(id)) return false;
  if (tx.get('choices', id)?.fieldId === TYPE_FIELD_ID) {
    for (const concept of tx.list('concepts')) {
      if (concept.typeId === id) tx.update('concepts', concept.id, { typeId: null });
    }
  }
  tx.remove('choices', id);
  return true;
}

/** Gives concepts a value in a field of the user, or takes it away with something empty. False when the field cannot have it, and nothing is changed then. */
export function setValue(
  tx: Tx,
  conceptIds: readonly Id[],
  fieldId: Id,
  value: FieldValue | undefined,
): boolean {
  const field = tx.get('fields', fieldId);
  if (!field || fieldId === TYPE_FIELD_ID) return false;
  const choices = { get: (id: Id) => tx.get('choices', id) };
  if (value !== undefined && !fitsField(field, value, choices)) return false;
  const updatedAt = nowIso();
  for (const id of conceptIds) {
    const concept = tx.get('concepts', id);
    if (!concept) continue;
    const { [fieldId]: before, ...others } = concept.values;
    // Nobody sees a choice that was deleted, so nobody has taken it away. It comes back with its choice.
    const unseen =
      field.isMultiple && Array.isArray(before)
        ? (before as readonly Id[]).filter((choice) => !choices.get(choice))
        : [];
    const next = unseen.length > 0 ? [...((value ?? []) as readonly Id[]), ...unseen] : value;
    if (isSame(before, next)) continue;
    const values = isEmptyValue(next) ? others : { ...others, [fieldId]: next! };
    tx.update('concepts', id, { values, updatedAt });
  }
  return true;
}
