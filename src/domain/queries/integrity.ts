import type { Id } from '../entities';
import { COLLECTION_NAMES, type CollectionName, type Collections, type Tx } from '../transaction';

type IdListsOf<T> = {
  [K in keyof T as T[K] extends readonly Id[] ? K : never]-?: CollectionName;
};

/** The lists in which records refer to others. The compiler asks for every one that an entity has. */
export const ID_LISTS: { [K in CollectionName]: IdListsOf<Collections[K]> } = {
  topics: { fundamentalConceptIds: 'concepts' },
  concepts: { topicIds: 'topics' },
  relationshipTypes: {},
  relationships: {},
  boards: { topicIds: 'topics', hiddenRelationshipIds: 'relationships' },
  boardNodes: {},
  questions: { topicIds: 'topics', conceptIds: 'concepts' },
  questionReviews: {},
  savedViews: {},
};

/** The topics and concepts that a record is linked with. That a board hides a connection is no link. */
export const linksOf = <K extends CollectionName>(collection: K, record: Collections[K]): Id[] =>
  Object.entries<CollectionName>(ID_LISTS[collection]).flatMap(([key, target]) =>
    target === 'relationships' ? [] : ((record as unknown as Record<string, Id[]>)[key] ?? []),
  );

/**
 * The ids of everything that is in use, by any record except the ignored ones. Undo asks for them so
 * that taking back a creation never destroys what has been built on it since.
 */
export function idsInUse(tx: Tx, ignored: ReadonlySet<Id>): ReadonlySet<Id> {
  const used = new Set<Id>();
  const collect = <K extends CollectionName>(
    collection: K,
    idsOf: (record: Collections[K]) => readonly Id[],
  ) => {
    for (const record of tx.list(collection)) {
      if (!ignored.has(record.id)) for (const id of idsOf(record)) used.add(id);
    }
  };
  for (const collection of COLLECTION_NAMES) {
    collect(collection, (record) => linksOf(collection, record));
  }
  collect('relationships', ({ sourceId, targetId, typeId }) => [sourceId, targetId, typeId]);
  collect('boardNodes', ({ boardId, conceptId }) => [boardId, conceptId]);
  collect('questionReviews', (review) => [review.questionId]);
  return used;
}
