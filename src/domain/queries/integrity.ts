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

/** Whether anything other than the ignored records refers to this concept. */
export function isConceptInUse(tx: Tx, conceptId: Id, ignored: ReadonlySet<Id>): boolean {
  const counts = (record: { id: Id }) => !ignored.has(record.id);
  return (
    tx
      .list('relationships')
      .some((r) => (r.sourceId === conceptId || r.targetId === conceptId) && counts(r)) ||
    tx.list('boardNodes').some((node) => node.conceptId === conceptId && counts(node)) ||
    tx.list('questions').some((question) => question.conceptIds.includes(conceptId))
  );
}
