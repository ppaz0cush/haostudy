import type { EntityState } from '@/data';
import {
  confidenceLabel,
  ownFieldIn,
  valueOf,
  type Concept,
  type FieldValue,
  type Id,
  type Question,
} from '@/domain';
import { IS_NEW } from '@/shared/config/space';
import { capitalize, formatDateTime } from '@/shared/lib/format';

export interface DetailOwner {
  collection: 'concepts' | 'questions';
  id: Id;
}

/** A field that the user has made, as `spreadValues` in the domain calls it. */
type OwnField = `field:${string}`;

/** What a concept or a question says about itself, apart from its text. His own fields stand beside the others. */
export type Details = Partial<Concept & Question> & { [name: OwnField]: FieldValue | undefined };

/** What the user has not written, or finds elsewhere: a text has versions of its own. */
type NotListed =
  | 'id'
  | 'documentId'
  | 'answerDocumentId'
  | 'difficulty'
  | 'lastReviewedAt'
  | 'lastResult'
  | 'practicedAt'
  | 'practiceCount'
  | 'reviewCount'
  | 'updatedAt'
  | 'datesSetAt'
  // Each of them is on its own (`OwnField`).
  | 'values';

/** The fields that a user can lose something in, in the order in which they are listed. */
export const FIELD_LABELS = {
  title: IS_NEW ? 'Name' : 'Title',
  typeId: 'Type',
  description: 'Description',
  note: 'Note',
  status: 'Status',
  priority: 'Priority',
  missed: 'Missed',
  confidence: 'Confidence',
  topicIds: 'Topics',
  subpageIds: 'Pages',
  conceptIds: 'Related knowledge',
  archivedAt: 'Archived',
  createdAt: 'Created',
} as const satisfies Record<Exclude<keyof (Concept & Question), NotListed>, string>;

type ReadyField = keyof typeof FIELD_LABELS;
export type FieldName = ReadyField | OwnField;

const READY_FIELDS = Object.keys(FIELD_LABELS) as ReadyField[];
const isOwnField = (name: string): name is OwnField => ownFieldIn(name) !== null;

/** All fields that one of these states can have. */
export const fieldNamesIn = (...states: readonly Details[]): FieldName[] => [
  ...READY_FIELDS,
  ...new Set(states.flatMap((state) => Object.keys(state).filter(isOwnField))),
];

type Names = Pick<EntityState, 'topics' | 'subpages' | 'concepts' | 'fields' | 'choices'>;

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
    case 'confidence':
      return confidenceLabel(details.confidence ?? null);
    case 'topicIds':
      return listOf(details.topicIds, (id) => names.topics.get(id)?.name ?? 'a deleted topic');
    case 'subpageIds':
      return listOf(details.subpageIds, (id) => names.subpages.get(id)?.name ?? 'a deleted page');
    case 'conceptIds':
      return listOf(
        details.conceptIds,
        (id) => names.concepts.get(id)?.title ?? 'a deleted concept',
      );
    case 'archivedAt':
      return details.archivedAt ? `Since ${formatDateTime(details.archivedAt)}` : 'Not archived';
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
  if (Array.isArray(value)) return listOf(value, (id) => choices.get(id)?.name ?? 'a deleted choice');
  return String(present ?? '');
}

const listOf = (ids: readonly Id[] = [], nameOf: (id: Id) => string): string =>
  ids.map(nameOf).join(', ');
