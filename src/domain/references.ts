import type { Id } from './entities';
import type { CollectionName, Collections } from './transaction';

type FieldWithIds<K extends CollectionName> = Extract<
  keyof Collections[K],
  `${string}Id` | `${string}Ids`
>;

/**
 * Which records belong together: the model of the data at a glance. Nothing may refer to something that does not
 * exist, so whoever deletes, restores, merges or imports records asks here. The compiler reports a property that is
 * missing, as long as its name ends with `Id` or `Ids`, and a test compares all of them with the database.
 *
 * The filter of a saved view may name what is gone. A text names its drawings and files, and a drawing its files, in
 * their content.
 */
export const REFERENCES = {
  topics: { fundamentalConceptIds: 'concepts' },
  concepts: { topicIds: 'topics', documentId: 'documents' },
  relationshipTypes: {},
  relationships: { sourceId: 'concepts', targetId: 'concepts', typeId: 'relationshipTypes' },
  boards: { topicIds: 'topics', hiddenRelationshipIds: 'relationships' },
  boardNodes: { boardId: 'boards', conceptId: 'concepts' },
  questions: { answerDocumentId: 'documents', topicIds: 'topics', conceptIds: 'concepts' },
  questionReviews: { questionId: 'questions' },
  attempts: { questionId: 'questions', documentId: 'documents', reviewId: 'questionReviews' },
  savedViews: {},
  templates: { documentId: 'documents' },
} as const satisfies {
  [K in CollectionName]: Readonly<Record<FieldWithIds<K>, CollectionName | 'documents'>>;
};

/** The properties of a record that refer to other records, and to which. */
export const linkFieldsOf = (
  collection: CollectionName,
): [field: string, target: CollectionName][] =>
  Object.entries<CollectionName | 'documents'>(REFERENCES[collection]).flatMap(([field, target]) =>
    target === 'documents' ? [] : [[field, target]],
  );

/** The properties of a record that lead to a text of its own, such as the answer to a question. */
export const textFieldsOf = (collection: CollectionName): string[] =>
  Object.entries<CollectionName | 'documents'>(REFERENCES[collection]).flatMap(([field, target]) =>
    target === 'documents' ? [field] : [],
  );

/** The ids in one of these properties: one, several, or none. */
export const idsIn = (record: object, field: string): readonly Id[] =>
  [(record as Record<string, Id | readonly Id[] | null | undefined>)[field] ?? []].flat();
