import type { Id } from '../entities';
import type { CollectionName, Collections, Tx } from '../transaction';

/**
 * Whether a record may (re)appear in the workspace. Undo uses this so that restoring something
 * never leaves a connection or board node pointing at a concept that has been deleted since.
 */
export function canExist<K extends CollectionName>(
  tx: Tx,
  collection: K,
  entity: Collections[K],
): boolean {
  switch (collection) {
    case 'relationships': {
      const { sourceId, targetId } = entity as Collections['relationships'];
      return Boolean(tx.get('concepts', sourceId) && tx.get('concepts', targetId));
    }
    case 'boardNodes': {
      const { id, boardId, conceptId } = entity as Collections['boardNodes'];
      return (
        Boolean(tx.get('boards', boardId) && tx.get('concepts', conceptId)) &&
        !tx
          .list('boardNodes')
          .some(
            (node) => node.id !== id && node.boardId === boardId && node.conceptId === conceptId,
          )
      );
    }
    case 'questionReviews':
      return Boolean(tx.get('questions', (entity as Collections['questionReviews']).questionId));
    default:
      return true;
  }
}

/**
 * Whether anything other than the ignored records refers to this one. Undo uses this so that taking
 * back a creation never destroys what has been built on it since.
 */
export function isInUse(
  tx: Tx,
  collection: CollectionName,
  id: Id,
  ignored: ReadonlySet<Id>,
): boolean {
  const others = <K extends CollectionName>(name: K) =>
    tx.list(name).filter((record) => !ignored.has(record.id));
  switch (collection) {
    case 'concepts':
      return (
        others('relationships').some((r) => r.sourceId === id || r.targetId === id) ||
        others('boardNodes').some((node) => node.conceptId === id) ||
        others('questions').some((question) => question.conceptIds.includes(id)) ||
        others('topics').some((topic) => topic.fundamentalConceptIds.includes(id))
      );
    case 'topics':
      return [...others('concepts'), ...others('questions'), ...others('boards')].some((record) =>
        record.topicIds.includes(id),
      );
    case 'relationshipTypes':
      return others('relationships').some((relationship) => relationship.typeId === id);
    case 'questions':
      return others('questionReviews').some((review) => review.questionId === id);
    case 'boards':
      return others('boardNodes').some((node) => node.boardId === id);
    default:
      return false;
  }
}
