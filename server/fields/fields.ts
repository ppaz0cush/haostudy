import {
  createChoice,
  createField,
  deleteChoice,
  deleteField,
  PERMANENT_IDS,
  TYPE_FIELD_ID,
  updateChoice,
  updateField,
  COLORS,
  type Id,
} from '@/domain';
import { ApiError } from '../http/errors';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { toPage, type Page, type PageRequest } from '../shared/pages';
import { read } from '../shared/read';
import { notFound, requireRecord, requireReferences } from '../shared/references';
import { all, isOneOf, select, withIds, type Found } from '../shared/selection';
import { within, type RecordStep, type Step } from '../shared/steps';
import { differing, type WorkingCopy } from '../shared/working-copy';
import {
  toField,
  type ChoiceChange,
  type FieldAnswer,
  type FieldChange,
  type NewField,
} from './schema';

/** In the order of the user, the types first. There are never many, so all of them are read. */
async function readFields(db: D1Database): Promise<FieldAnswer[]> {
  const { fields, choices } = await read(db, { fields: all('fields'), choices: all('choices') });
  return fields
    .toSorted(
      ({ value: a }, { value: b }) =>
        Number(b.id === TYPE_FIELD_ID) - Number(a.id === TYPE_FIELD_ID) ||
        a.order - b.order ||
        a.name.localeCompare(b.name),
    )
    .map((field) => toField(field, choices));
}

export async function listFields(
  db: D1Database,
  { limit, offset }: PageRequest,
): Promise<Page<FieldAnswer>> {
  const fields = await readFields(db);
  return toPage(fields.slice(offset, offset + limit), fields.length, offset);
}

export async function getField(db: D1Database, id: Id): Promise<FieldAnswer> {
  const field = (await readFields(db)).find((one) => one.id === id);
  if (!field) throw notFound('fields', id);
  return field;
}

const answerFrom = (copy: WorkingCopy, id: Id): FieldAnswer =>
  toField(
    copy.found('fields', id),
    copy.list('choices').map((choice): Found<'choices'> => copy.found('choices', choice.id)),
  );

export const newField = ({
  choices = [],
  order,
  tableViewId,
  ...draft
}: NewField): Step<FieldAnswer> => ({
  load: [all('fields'), all('choices'), withIds('tableViews', tableViewId ? [tableViewId] : [])],
  change: (copy) => {
    requireReferences(copy, 'tableViews', 'body.tableViewId', tableViewId ? [tableViewId] : []);
    requireNewName(copy, draft.name);
    const { id } = createField(copy, draft, tableViewId ? { shownIn: tableViewId } : {});
    if (order !== undefined) updateField(copy, id, { order });
    changeChoices(copy, id, choices);
    return answerFrom(copy, id);
  },
});

export const addField = (editor: Editor, draft: NewField): Promise<FieldAnswer> =>
  edit(editor, newField(draft));

export const fieldChange = (
  id: Id,
  { choices = [], ...change }: FieldChange,
): RecordStep<'fields', FieldAnswer> => ({
  table: 'fields',
  id,
  load: [all('fields'), all('choices')],
  change: (copy, field) => {
    const patch = differing(field, change);
    if (patch && id === TYPE_FIELD_ID) {
      throw new ApiError('bad_request', 'The app needs the type as it is. Only change its choices');
    }
    if (patch?.name !== undefined) requireNewName(copy, patch.name, id);
    if (patch) updateField(copy, id, patch);
    changeChoices(copy, id, choices);
    return answerFrom(copy, id);
  },
});

export const changeField = (editor: Editor, id: Id, change: FieldChange): Promise<FieldAnswer> =>
  editRecord(editor, fieldChange(id, change));

const isSameName = (one: string, other: string): boolean =>
  one.trim().toLowerCase() === other.trim().toLowerCase();

/** The app allows two with the same name. But a program that makes a second one has nearly always overlooked the first. */
function requireNewName(copy: WorkingCopy, name: string, id?: Id): void {
  const same = copy.list('fields').find((one) => one.id !== id && isSameName(one.name, name));
  if (!same) return;
  throw new ApiError(
    'inconsistent',
    `body.name: there is a field "${same.name}" already, "${same.id}". Use that one, or another name`,
  );
}

function changeChoices(copy: WorkingCopy, fieldId: Id, choices: readonly ChoiceChange[]): void {
  const { holds, name: itsName } = requireRecord(copy, 'fields', fieldId);
  if (choices.length > 0 && holds !== 'choices') {
    throw new ApiError('bad_request', `body.choices: "${itsName}" holds a ${holds}, no choices`);
  }
  choices.forEach((given, index) =>
    within(`body.choices.${index}`, () => changeOneChoice(copy, fieldId, given)),
  );
}

function changeOneChoice(
  copy: WorkingCopy,
  fieldId: Id,
  { id, name, ...look }: ChoiceChange,
): void {
  const others = copy.list('choices').filter((it) => it.fieldId === fieldId && it.id !== id);
  const same = name !== undefined && others.find((other) => isSameName(other.name, name));
  if (same) {
    throw new ApiError(
      'inconsistent',
      `body.name: this field has "${same.name}" already, "${same.id}"`,
    );
  }
  if (id === undefined) {
    if (name === undefined) throw new ApiError('bad_request', 'body.name: is needed for a new one');
    // As in the app, neighbors differ. Gray is what nobody has given a color.
    const color = COLORS[(others.length % (COLORS.length - 1)) + 1]!;
    const created = createChoice(copy, { fieldId, name, color: look.color ?? color });
    if (created && look.order !== undefined) updateChoice(copy, created.id, { order: look.order });
    return;
  }
  const choice = copy.get('choices', id);
  if (choice?.fieldId !== fieldId) {
    throw new ApiError(
      'not_found',
      `body.id: this field has no choice "${id}". GET /fields/{id} lists its choices`,
    );
  }
  const patch = differing(choice, { name, ...look });
  if (patch) updateChoice(copy, id, patch);
}

const requireNotPermanent = (ids: readonly Id[]): void => {
  const needed = ids.find((id) => PERMANENT_IDS.includes(id));
  if (needed === undefined) return;
  throw new ApiError(
    'bad_request',
    `"${needed}" cannot be deleted, because the app itself needs it: the type of a concept, and the types "question" and "template"`,
  );
};

/** The concepts keep their values, which nobody sees any more, so that everything is there again when it is restored. */
export const removalOfFields = (ids: readonly Id[]): Removal => ({
  load: [select('choices', isOneOf('t.field_id', ids))],
  change: (copy) => {
    requireNotPermanent(ids);
    ids.forEach((id) => deleteField(copy, id));
  },
});

/** The same. But concepts of a type that is deleted have none then. */
export const removalOfChoices = (ids: readonly Id[]): Removal => ({
  load: [select('concepts', isOneOf('t.type_id', ids))],
  change: (copy) => {
    requireNotPermanent(ids);
    ids.forEach((id) => deleteChoice(copy, id));
  },
});

export const removeField = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'fields', id, removalOfFields([id]));

export const removeChoice = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'choices', id, removalOfChoices([id]));
