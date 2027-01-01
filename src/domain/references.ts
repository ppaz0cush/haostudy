import type { Concept, Id } from './entities';
import type { CollectionName, Collections } from './transaction';

/** What is only loaded when it is shown, and belongs to the record that names it. */
type Content = 'documents' | 'drawings';

type FieldWithIds<K extends CollectionName> = Extract<
  keyof Collections[K],
  `${string}Id` | `${string}Ids`
>;

/**
 * Which records belong together: the model of the data at a glance. Nothing may refer to something that does not
 * exist, so whoever deletes, restores, merges or imports records asks here. The compiler reports a property that is
 * missing, as long as its name ends with `Id` or `Ids`, and a test compares all of them with the database.
 *
 * The values of a concept (`values`) and the filter of a view may name what is gone. A text names its drawings and files, and a drawing its files, in
 * their content.
 */
export const REFERENCES = {
  topics: { parentId: 'topics' },
  concepts: { topicIds: 'topics', documentId: 'documents', typeId: 'choices' },
  relationshipTypes: {},
  relationships: { sourceId: 'concepts', targetId: 'concepts', typeId: 'relationshipTypes' },
  fields: {},
  choices: { fieldId: 'fields' },
  folders: { parentId: 'folders' },
  tableViews: { folderId: 'folders' },
  practiceResults: { conceptId: 'concepts' },
} as const satisfies {
  [K in CollectionName]: Readonly<Record<FieldWithIds<K>, CollectionName | Content>>;
};

/** What has a text of its own. Whatever does something for each of them is written so that the compiler asks for a new one. */
export type TextCollection = {
  [K in CollectionName]: 'documents' extends (typeof REFERENCES)[K][keyof (typeof REFERENCES)[K]]
    ? K
    : never;
}[CollectionName];

const fieldsOf = (collection: CollectionName) =>
  Object.entries<CollectionName | Content>(REFERENCES[collection]);

/** The properties of a record that refer to other records, and to which. */
export const linkFieldsOf = (
  collection: CollectionName,
): [field: string, target: CollectionName][] =>
  fieldsOf(collection).flatMap(([field, target]) =>
    target === 'documents' || target === 'drawings' ? [] : [[field, target]],
  );

/** The records that it cannot be without. */
export const linksOfRecord = (collection: CollectionName, record: object): Id[] =>
  linkFieldsOf(collection).flatMap(([field]) => idsIn(record, field));

/** Everything that a record needs, with the fields and choices of its values. They may be missing, but taking back that one was made must not hide what the user has chosen since. */
export const idsNeededBy = (collection: CollectionName, record: object): Id[] => [
  ...linksOfRecord(collection, record),
  ...Object.entries((record as Partial<Pick<Concept, 'values'>>).values ?? {}).flatMap(
    ([fieldId, value]) => [fieldId, ...(Array.isArray(value) ? (value as readonly Id[]) : [])],
  ),
];

/** The properties of a record that lead to a text of its own, such as the page of a concept. */
export const textFieldsOf = (collection: CollectionName): string[] =>
  fieldsOf(collection).flatMap(([field, target]) => (target === 'documents' ? [field] : []));

/** The same, and those that lead to its drawing: everything that belongs to the record without being in it. */
export const contentFieldsOf = (collection: CollectionName): string[] =>
  fieldsOf(collection).flatMap(([field, target]) =>
    target === 'documents' || target === 'drawings' ? [field] : [],
  );

/** The ids in one of these properties: one, several, or none. */
export const idsIn = (record: object, field: string): readonly Id[] =>
  [(record as Record<string, Id | readonly Id[] | null | undefined>)[field] ?? []].flat();
