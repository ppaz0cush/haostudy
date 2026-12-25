import { FALLBACK_RELATIONSHIP_TYPE_ID, type Id, type Relationship } from '../entities';
import { indexBy } from '../queries/indexes';
import type { CollectionName, Collections, Tx } from '../transaction';
import { summarizeReviews } from './questions';
import { indexedDuplicateFinder } from './relationships';

type RecordRef = { collection: CollectionName; id: Id };
type Lookup = Pick<Tx, 'get'>;

/**
 * Undo puts records back into the state they had once. This makes these records fit to everything
 * that has changed since, so that the rules in docs/domain.md hold again. What cannot exist any more
 * stays as it is `now`, before undoing.
 */
export function fitRestored(tx: Tx, now: Lookup, restored: readonly RecordRef[]): void {
  const idsOf = (collection: CollectionName) =>
    restored.filter((record) => record.collection === collection).map(({ id }) => id);

  fitRelationships(tx, now, idsOf('relationships'));
  fitBoardNodes(tx, idsOf('boardNodes'));
  fitReviews(tx, now, idsOf('questionReviews'));
  // Last, because a connection that was refused must not be hidden on a board either.
  for (const { collection, id } of restored) dropMissingIds(tx, collection, id);
}

function fitRelationships(tx: Tx, now: Lookup, ids: readonly Id[]): void {
  if (ids.length === 0) return;
  const findDuplicate = indexedDuplicateFinder(tx);
  for (const id of ids) {
    const current = now.get('relationships', id);
    // This is what happened to the other connections of its kind when the kind was deleted.
    if (!current && !tx.get('relationshipTypes', tx.get('relationships', id)?.typeId ?? '')) {
      tx.update('relationships', id, { typeId: FALLBACK_RELATIONSHIP_TYPE_ID });
    }
    const relationship = tx.get('relationships', id);
    if (!relationship || (current && isUnchanged(relationship, current))) continue;
    const canExist =
      tx.get('relationshipTypes', relationship.typeId) &&
      tx.get('concepts', relationship.sourceId) &&
      tx.get('concepts', relationship.targetId) &&
      !findDuplicate(relationship, id);
    if (canExist) continue;
    if (current) tx.put('relationships', current);
    else tx.remove('relationships', id);
  }
}

/** Two tabs can have created the same connection. That must not prevent undoing a new label. */
const isUnchanged = (a: Relationship, b: Relationship): boolean =>
  a.typeId === b.typeId &&
  a.directed === b.directed &&
  a.sourceId === b.sourceId &&
  a.targetId === b.targetId;

function fitBoardNodes(tx: Tx, ids: readonly Id[]): void {
  if (ids.length === 0) return;
  const byConcept = indexBy(tx.list('boardNodes'), ({ conceptId }) => [conceptId]);
  for (const id of ids) {
    const node = tx.get('boardNodes', id);
    if (!node) continue;
    const { boardId, conceptId } = node;
    const isElsewhere = byConcept
      .get(conceptId)
      ?.some((other) => other.boardId === boardId && other.id !== id);
    if (isElsewhere || !tx.get('boards', boardId) || !tx.get('concepts', conceptId)) {
      tx.remove('boardNodes', id);
    }
  }
}

function fitReviews(tx: Tx, now: Lookup, ids: readonly Id[]): void {
  const rated = new Set<Id>();
  for (const id of ids) {
    const questionId = tx.get('questionReviews', id)?.questionId;
    if (!questionId) continue;
    if (!tx.get('questions', questionId)) tx.remove('questionReviews', id);
    // A question that returns brings its reviews with it. Another tab may have rated any other.
    else if (now.get('questions', questionId)) rated.add(questionId);
  }
  for (const questionId of rated) summarizeReviews(tx, questionId);
}

/** The lists in which records refer to others. */
const LISTS: {
  [K in CollectionName]?: Partial<Record<keyof Collections[K], CollectionName>>;
} = {
  topics: { fundamentalConceptIds: 'concepts' },
  concepts: { topicIds: 'topics' },
  boards: { topicIds: 'topics', hiddenRelationshipIds: 'relationships' },
  questions: { topicIds: 'topics', conceptIds: 'concepts' },
};

function dropMissingIds(tx: Tx, collection: CollectionName, id: Id): void {
  for (const [key, target] of Object.entries(LISTS[collection] ?? {})) {
    const ids = (tx.get(collection, id) as Record<string, readonly Id[]> | undefined)?.[key] ?? [];
    const existing = ids.filter((other) => tx.get(target, other));
    if (existing.length < ids.length) tx.update(collection, id, { [key]: existing });
  }
}
