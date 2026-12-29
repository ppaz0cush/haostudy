import type { EntityState } from '@/data';
import { confidenceLabel, type Concept, type Id, type Question } from '@/domain';
import { capitalize, formatDateTime } from '@/shared/lib/format';

export interface DetailOwner {
  collection: 'concepts' | 'questions';
  id: Id;
}

/** What a concept or a question says about itself, apart from its text. */
export type Details = Partial<Concept & Question>;

/** What the user has not written, or finds elsewhere: a text has versions of its own. */
type NotListed =
  | 'id'
  | 'documentId'
  | 'answerDocumentId'
  | 'difficulty'
  | 'lastReviewedAt'
  | 'reviewCount'
  | 'updatedAt'
  | 'datesSetAt';

/** The fields that a user can lose something in, in the order in which they are listed. */
export const FIELD_LABELS = {
  title: 'Title',
  description: 'Description',
  note: 'Note',
  status: 'Status',
  priority: 'Priority',
  confidence: 'Confidence',
  topicIds: 'Topics',
  subpageIds: 'Pages',
  conceptIds: 'Related knowledge',
  references: 'References',
  archivedAt: 'Archived',
  createdAt: 'Created',
} as const satisfies Record<Exclude<keyof Details, NotListed>, string>;

export type FieldName = keyof typeof FIELD_LABELS;

const FIELD_NAMES = Object.keys(FIELD_LABELS) as FieldName[];

/** Questions still store references, but the app does not show them, so restoring them would do nothing visible. */
export const fieldsOf = (collection: DetailOwner['collection']): readonly FieldName[] =>
  collection === 'questions' ? FIELD_NAMES.filter((name) => name !== 'references') : FIELD_NAMES;

type Names = Pick<EntityState, 'topics' | 'subpages' | 'concepts'>;

/** The value of a field in words. Empty when there is none. */
export function describeValue(field: FieldName, details: Details, names: Names): string {
  switch (field) {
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
    case 'references':
      return (details.references ?? []).map(({ title, url }) => `${title} (${url})`).join('\n');
    case 'archivedAt':
      return details.archivedAt ? `Since ${formatDateTime(details.archivedAt)}` : 'Not archived';
    case 'createdAt':
      return details.createdAt ? formatDateTime(details.createdAt) : '';
    default:
      return details[field] ?? '';
  }
}

const listOf = (ids: readonly Id[] = [], nameOf: (id: Id) => string): string =>
  ids.map(nameOf).join(', ');
