import {
  FALLBACK_RELATIONSHIP_TYPE_ID,
  type BoardNode,
  type Id,
  type Relationship,
} from '../entities';
import { frameOf, isInside } from '../queries/frames';
import { indexBy } from '../queries/indexes';
import { idsIn, linkFieldsOf } from '../references';
import type { CollectionName, Collections, Tx } from '../transaction';
import { updateAttempt } from './attempts';
import { createConcept, updateConcepts } from './concepts';
import { summarizeReviews, updateQuestions } from './questions';
import { deleteRelationships, indexedDuplicateFinder } from './relationships';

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
  for (const id of idsOf('boardFrames')) fitFrame(tx, id);
  fitBoardNodes(tx, now, idsOf('boardNodes'));
  for (const id of idsOf('boardFrames')) refillFrame(tx, now, id);
  fitReviews(tx, now, idsOf('questionReviews'));
  recountReviews(tx, now, idsOf('questions'));
  for (const id of idsOf('attempts')) fitAttempt(tx, id);
  for (const id of idsOf('subpages')) fitSubpage(tx, id);
  // Last, because a connection that was refused must not be hidden on a board either.
  for (const { collection, id } of restored) dropMissingIds(tx, collection, id);
}

function fitRelationships(tx: Tx, now: Lookup, ids: readonly Id[]): void {
  if (ids.length === 0) return;
  const findDuplicate = indexedDuplicateFinder(tx);
  const isComplete = ({ typeId, sourceId, targetId }: Relationship) =>
    tx.get('relationshipTypes', typeId) &&
    tx.get('concepts', sourceId) &&
    tx.get('concepts', targetId);
  for (const id of ids) {
    const current = now.get('relationships', id);
    // This is what happened to the other connections of its kind when the kind was deleted.
    if (!current && !tx.get('relationshipTypes', tx.get('relationships', id)?.typeId ?? '')) {
      tx.update('relationships', id, { typeId: FALLBACK_RELATIONSHIP_TYPE_ID });
    }
    const relationship = tx.get('relationships', id);
    if (!relationship || (current && isUnchanged(relationship, current))) continue;
    if (isComplete(relationship) && !findDuplicate(relationship, id)) continue;
    // Redo of deleting a kind takes away what the connection has now, too.
    if (current && isComplete(current)) tx.put('relationships', current);
    else deleteRelationships(tx, [id]);
  }
}

/** Two tabs can have created the same connection. That must not prevent undoing a new label. */
const isUnchanged = (a: Relationship, b: Relationship): boolean =>
  a.typeId === b.typeId &&
  a.directed === b.directed &&
  a.sourceId === b.sourceId &&
  a.targetId === b.targetId;

function fitBoardNodes(tx: Tx, now: Lookup, ids: readonly Id[]): void {
  if (ids.length === 0) return;
  const byConcept = indexBy(tx.list('boardNodes'), ({ conceptId }) => [conceptId]);
  for (const id of ids) {
    dropMissingFrame(tx, id);
    const node = tx.get('boardNodes', id);
    if (!node || now.get('boardNodes', id)) continue;
    const { boardId, conceptId } = node;
    // Two tabs can have added the concept at the same moment. Then one of the two returns.
    const isThere = byConcept
      .get(conceptId)
      ?.some(
        (other) => other.boardId === boardId && other.id !== id && tx.get('boardNodes', other.id),
      );
    if (isThere || !tx.get('boards', boardId) || !tx.get('concepts', conceptId)) {
      tx.remove('boardNodes', id);
    }
  }
}

function fitFrame(tx: Tx, id: Id): void {
  const frame = tx.get('boardFrames', id);
  if (frame && !tx.get('boards', frame.boardId)) tx.remove('boardFrames', id);
}

/**
 * A frame that returns to its board is as if it was drawn again: what is inside and in no other frame belongs to it. Those that
 * were in it say so themselves, unless it was drawn and deleted before anything was saved. Then nobody has noted it.
 */
function refillFrame(tx: Tx, now: Lookup, id: Id): void {
  const frame = tx.get('boardFrames', id);
  if (!frame || now.get('boardFrames', id) || !now.get('boards', frame.boardId)) return;
  const frames = { get: (frameId: Id) => tx.get('boardFrames', frameId) };
  for (const node of tx.list('boardNodes')) {
    if (node.boardId !== frame.boardId || !isInside(frame, node) || frameOf(node, frames)) continue;
    tx.update('boardNodes', node.id, { frameId: id });
  }
}

function dropMissingFrame(tx: Tx, nodeId: Id): void {
  const frameId = tx.get('boardNodes', nodeId)?.frameId;
  if (frameId && !tx.get('boardFrames', frameId))
    tx.update('boardNodes', nodeId, { frameId: null });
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

/** A review of a question that returns may have been deleted on its own before. Then it does not return with it. */
function recountReviews(tx: Tx, now: Lookup, questionIds: readonly Id[]): void {
  const returned = questionIds.flatMap((id) =>
    now.get('questions', id) ? [] : (tx.get('questions', id) ?? []),
  );
  if (returned.length === 0) return;
  const reviews = indexBy(tx.list('questionReviews'), ({ questionId }) => [questionId]);
  for (const { id, reviewCount } of returned) {
    if (reviewCount !== (reviews.get(id)?.length ?? 0)) summarizeReviews(tx, id);
  }
}

/** An attempt belongs to its question. Without the review that it was rated with, it is not finished again. */
function fitAttempt(tx: Tx, id: Id): void {
  const attempt = tx.get('attempts', id);
  if (!attempt) return;
  if (!tx.get('questions', attempt.questionId)) tx.remove('attempts', id);
  else if (attempt.reviewId && !tx.get('questionReviews', attempt.reviewId)) {
    tx.update('attempts', id, { reviewId: null });
  }
}

/**
 * There are two levels, so whatever is in a subpage has none in it. Where that is not so any more, for example because two
 * computers have put two of them into each other, it goes to the first level, where it is found with all that is on it.
 */
function fitSubpage(tx: Tx, id: Id): void {
  const subpage = tx.get('subpages', id);
  if (!subpage?.parentId) return;
  const parent = tx.get('subpages', subpage.parentId);
  const isParent = tx.list('subpages').some((other) => other.parentId === id);
  if (isParent || parent?.parentId !== null || parent.scope !== subpage.scope) {
    tx.update('subpages', id, { parentId: null });
  }
}

/**
 * Makes records fit together that were changed in different places at once, or come from data that did not have to
 * follow all rules. One tab gives a concept to a topic, for example, while another one deletes the topic. Afterwards
 * no record refers to something that does not exist, which the database would refuse. The first of `records` give way
 * when only one of two can stay.
 */
export function repairReferences(tx: Tx, records: readonly RecordRef[]): void {
  const existing = <K extends CollectionName>(collection: K): Collections[K][] =>
    records.flatMap((record) => {
      const found = record.collection === collection && tx.get(collection, record.id);
      return found ? [found] : [];
    });

  for (const { id, sourceId, targetId, typeId } of existing('relationships')) {
    if (!tx.get('concepts', sourceId) || !tx.get('concepts', targetId)) {
      deleteRelationships(tx, [id]);
    } else if (!tx.get('relationshipTypes', typeId)) {
      tx.update('relationships', id, { typeId: FALLBACK_RELATIONSHIP_TYPE_ID });
    }
  }
  for (const { id } of existing('boardFrames')) fitFrame(tx, id);
  const nodes = existing('boardNodes');
  const placeOf = ({ boardId, conceptId }: BoardNode) => `${boardId} ${conceptId}`;
  const byPlace = nodes.length > 0 ? indexBy(tx.list('boardNodes'), (it) => [placeOf(it)]) : null;
  for (const node of nodes) {
    const isThere = byPlace
      ?.get(placeOf(node))
      ?.some(({ id }) => id !== node.id && tx.get('boardNodes', id));
    if (isThere || !tx.get('boards', node.boardId) || !tx.get('concepts', node.conceptId)) {
      tx.remove('boardNodes', node.id);
    } else dropMissingFrame(tx, node.id);
  }
  for (const { id, questionId } of existing('questionReviews')) {
    if (!tx.get('questions', questionId)) tx.remove('questionReviews', id);
  }
  for (const { id } of existing('attempts')) fitAttempt(tx, id);
  for (const { id } of existing('subpages')) fitSubpage(tx, id);
  for (const { collection, id } of records) dropMissingIds(tx, collection, id);
}

/** The lists in which records refer to others. */
export const listsOf = (collection: CollectionName) =>
  linkFieldsOf(collection).filter(([field]) => field.endsWith('Ids'));

/** Also those that are in a list twice, which means nothing and is stored once. */
function dropMissingIds(tx: Tx, collection: CollectionName, id: Id): void {
  for (const [key, target] of listsOf(collection)) {
    const ids = idsIn(tx.get(collection, id) ?? {}, key);
    const existing = [...new Set(ids)].filter((other) => tx.get(target, other));
    if (existing.length < ids.length) tx.update(collection, id, { [key]: existing });
  }
}

/**
 * How deleting other records has changed this one. The history only knows how it was before, and by now it may look
 * different for other reasons. Undo needs both to tell what exactly it has to give back.
 */
export function afterDeletion<K extends CollectionName>(
  collection: K,
  record: Collections[K],
  isDeleted: (collection: CollectionName, id: Id) => boolean,
): Collections[K] {
  const after = { ...record } as Record<string, unknown>;
  for (const [key, target] of listsOf(collection)) {
    after[key] = idsIn(record, key).filter((id) => !isDeleted(target, id));
  }
  if (collection === 'relationships' && isDeleted('relationshipTypes', after.typeId as Id)) {
    after.typeId = FALLBACK_RELATIONSHIP_TYPE_ID;
  }
  if (collection === 'boardNodes' && isDeleted('boardFrames', after.frameId as Id)) {
    after.frameId = null;
  }
  if (collection === 'attempts' && isDeleted('questionReviews', after.reviewId as Id)) {
    after.reviewId = null;
  }
  if (collection === 'subpages' && isDeleted('subpages', after.parentId as Id)) {
    after.parentId = null;
  }
  return after as unknown as Collections[K];
}

/** The topics, subpages and concepts that a record is linked with. */
export const linksOf = <K extends CollectionName>(collection: K, record: Collections[K]): Id[] => [
  ...listsOf(collection).flatMap(([key, target]) =>
    target === 'relationships' ? [] : idsIn(record, key),
  ),
  ...(collection === 'subpages' ? idsIn(record, 'parentId') : []),
];

/**
 * Gives a text that nothing leads to an owner again: the one that it was written for if that has no other text by now, and otherwise
 * a new concept. Returns the owner.
 */
export function adoptText(tx: Tx, documentId: Id): RecordRef {
  const id = documentId.replace(/^doc_/, '');
  if (tx.get('concepts', id)?.documentId === null) {
    updateConcepts(tx, [id], { documentId });
    return { collection: 'concepts', id };
  }
  if (tx.get('questions', id)?.answerDocumentId === null) {
    updateQuestions(tx, [id], { answerDocumentId: documentId });
    return { collection: 'questions', id };
  }
  if (tx.get('attempts', id)?.documentId === null) {
    updateAttempt(tx, id, { documentId });
    return { collection: 'attempts', id };
  }
  return {
    collection: 'concepts',
    id: createConcept(tx, { title: 'Restored text', documentId }).id,
  };
}
