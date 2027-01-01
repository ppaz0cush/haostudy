import type { EntityState } from '@/data';
import { ownFieldIn, valueOf, type Concept, type FieldValue, type Id } from '@/domain';
import { capitalize, formatDateTime } from '@/shared/lib/format';

/** A field that the user has made, as `spreadValues` in the domain calls it. */
type OwnField = `field:${string}`;

/** What a concept says about itself, apart from its page. His own fields stand beside the others. */
export type Details = Partial<Concept> & { [name: OwnField]: FieldValue | undefined };

/** What the user has not written, or finds elsewhere: a text has versions of its own. */
type NotListed =
  | 'id'
  | 'documentId'
  | 'lastResult'
  | 'practicedAt'
  | 'practiceCount'
  | 'updatedAt'
  | 'datesSetAt'
  // Each of them is on its own (`OwnField`).
  | 'values';

/** The fields that a user can lose something in, in the order in which they are listed. */
export const FIELD_LABELS = {
  title: 'Name',
  otherNames: 'Other names',
  typeId: 'Type',
  status: 'Status',
  priority: 'Priority',
  missed: 'Missed',
  topicIds: 'Topics',
  createdAt: 'Created',
} as const satisfies Record<Exclude<keyof Concept, NotListed>, string>;

type ReadyField = keyof typeof FIELD_LABELS;
export type FieldName = ReadyField | OwnField;

const READY_FIELDS = Object.keys(FIELD_LABELS) as ReadyField[];
const isOwnField = (name: string): name is OwnField => ownFieldIn(name) !== null;

/** All fields that one of these states can have. */
export const fieldNamesIn = (...states: readonly Details[]): FieldName[] => [
  ...READY_FIELDS,
  ...new Set(states.flatMap((state) => Object.keys(state).filter(isOwnField))),
];

type Names = Pick<EntityState, 'topics' | 'fields' | 'choices'>;

export const labelOf = (field: FieldName, { fields }: Pick<Names, 'fields'>): string =>
  isOwnField(field)
    ? (fields.get(ownFieldIn(field)!)?.name ?? 'A deleted field')
    : FIELD_LABELS[field];

/** The value of a field in words. Empty when there is none. */
export function describeValue(field: FieldName, details: Details, names: Names): string {
  if (isOwnField(field)) return describeOwn(field, details, names);
  switch (field) {
    case 'typeId':
      return details.typeId ? (names.choices.get(details.typeId)?.name ?? 'a deleted type') : '';
    case 'status':
    case 'priority':
      return capitalize(details[field] ?? '');
    case 'topicIds':
      return listOf(details.topicIds, (id) => names.topics.get(id)?.name ?? 'a deleted topic');
    case 'otherNames':
      return (details.otherNames ?? []).join(', ');
    case 'createdAt':
      return details.createdAt ? formatDateTime(details.createdAt) : '';
    default:
      return details[field] ?? '';
  }
}

function describeOwn(name: OwnField, details: Details, { fields, choices }: Names): string {
  const field = fields.get(ownFieldIn(name)!);
  const value = details[name];
  if (!field || value === undefined) return '';
  const present = valueOf({ values: { [field.id]: value } }, field, choices);
  if (Array.isArray(value))
    return listOf(value, (id) => choices.get(id)?.name ?? 'a deleted choice');
  return String(present ?? '');
}

const listOf = (ids: readonly Id[] = [], nameOf: (id: Id) => string): string =>
  ids.map(nameOf).join(', ');
