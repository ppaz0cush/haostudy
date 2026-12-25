import type { Id } from '../entities';
import type { CollectionName, Collections, Tx } from '../transaction';

/**
 * The ids of everything that is in use, by any record except the ignored ones. Undo asks for them so
 * that taking back a creation never destroys what has been built on it since. That a board hides a
 * connection is no use of it.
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
  collect('topics', (topic) => topic.fundamentalConceptIds);
  collect('concepts', (concept) => concept.topicIds);
  collect('relationships', ({ sourceId, targetId, typeId }) => [sourceId, targetId, typeId]);
  collect('boards', (board) => board.topicIds);
  collect('boardNodes', ({ boardId, conceptId }) => [boardId, conceptId]);
  collect('questions', ({ topicIds, conceptIds }) => [...topicIds, ...conceptIds]);
  collect('questionReviews', (review) => [review.questionId]);
  return used;
}
