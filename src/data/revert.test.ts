import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addConceptToBoard,
  beginAttempt,
  changeRelationshipType,
  correctReview,
  createBoard,
  createConcept,
  createQuestion,
  createRelationship,
  createRelationshipType,
  createTopic,
  deleteBoard,
  deleteConcepts,
  deleteQuestions,
  deleteRelationships,
  deleteRelationshipType,
  deleteTopic,
  ensureFallbackRelationshipType,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  rateAttempt,
  recordReview,
  removeReview,
  setRelationshipsHidden,
  updateAttempt,
  updateBoardNodes,
  updateConcepts,
  updateQuestions,
  updateRelationship,
  updateTopic,
  type Concept,
  type Confidence,
  type Id,
  type Tx,
} from '@/domain';
import { replaceEntities, useEntities } from './entity-store';
import { emptySnapshot } from './snapshot';
import { addConcept } from './testing';
import { clearHistory, redo, transact, undo, undoHandle } from './transactions';

/** What undo does when something else has changed since: a later step, another board, another tab. */
const state = () => useEntities.getState();
const connections = () => [...state().relationships.values()];
/** Runs a step and returns the "Undo" of its message, which can be used after later steps. */
function step(operation: (tx: Tx) => unknown, scope?: string) {
  transact({ label: 'Step', scope }, operation);
  return undoHandle(scope);
}

let a: Concept;
let b: Concept;
beforeEach(() => {
  replaceEntities(emptySnapshot().collections);
  transact({ label: 'setup' }, (tx) => ensureFallbackRelationshipType(tx));
  a = addConcept('A');
  b = addConcept('B');
  clearHistory();
});

const connect = (typeId?: string) => (tx: Tx) =>
  createRelationship(tx, { sourceId: a.id, targetId: b.id, typeId })!;
const addKind = (name: string) =>
  transact({ label: 'Add kind' }, (tx) => createRelationshipType(tx, { name }));

describe('a connection that was taken back or deleted', () => {
  it('does not return when its concept is gone', () => {
    const { id } = transact({ label: 'Connect' }, connect());
    const undoDisconnect = step((tx) => deleteRelationships(tx, [id]));
    step((tx) => deleteConcepts(tx, [a.id]));
    expect(undoDisconnect()?.done).toBe(false);
    expect(connections()).toEqual([]);
  });

  it('does not return next to one that was drawn again', () => {
    const { id } = transact({ label: 'Connect' }, connect());
    step((tx) => deleteRelationships(tx, [id]), 'one');
    const again = transact({ label: 'Connect', scope: 'two' }, connect());
    expect(undo('one')?.done).toBe(false);
    expect(connections()).toEqual([again]);
  });

  it('is not drawn a second time by redo', () => {
    step(connect(), 'one');
    undo('one');
    const again = transact({ label: 'Connect', scope: 'two' }, connect());
    expect(redo('one')?.done).toBe(false);
    expect(connections()).toEqual([again]);
  });

  it('gets the generic kind when its own was deleted, and leaves no trace on boards', () => {
    const uses = addKind('uses');
    const { id } = transact({ label: 'Connect' }, connect(uses.id));
    const board = transact({ label: 'Add board' }, (tx) => createBoard(tx, { name: 'Board' }));
    const hidden = () => state().boards.get(board.id)?.hiddenRelationshipIds;
    step((tx) => setRelationshipsHidden(tx, board.id, [id], true));
    const undoDisconnect = step((tx) => deleteRelationships(tx, [id]));
    step((tx) => deleteRelationshipType(tx, uses.id));
    expect(undoDisconnect()?.done).toBe(true);
    expect(connections()).toMatchObject([{ id, typeId: FALLBACK_RELATIONSHIP_TYPE_ID }]);
    expect(hidden()).toEqual([id]);

    // The same again, but by now the two are connected with the generic kind.
    const undoAgain = step((tx) => deleteRelationships(tx, [id]));
    transact({ label: 'Connect' }, connect());
    undoAgain();
    expect(connections()).toHaveLength(1);
    expect(hidden()).toEqual([]);
  });

  it('is no longer hidden anywhere when drawing it is undone', () => {
    const board = transact({ label: 'Add board' }, (tx) => createBoard(tx, { name: 'Board' }));
    const { id } = transact({ label: 'Connect', scope: 'one' }, connect());
    step((tx) => setRelationshipsHidden(tx, board.id, [id], true), 'two');
    expect(undo('one')?.done).toBe(true);
    expect(state().boards.get(board.id)?.hiddenRelationshipIds).toEqual([]);
  });
});

describe('an edited connection', () => {
  it('keeps its kind when the two are connected with the former one again', () => {
    const uses = addKind('uses');
    const { id } = transact({ label: 'Connect' }, connect(uses.id));
    const undoKind = step((tx) => changeRelationshipType(tx, id, FALLBACK_RELATIONSHIP_TYPE_ID));
    const again = transact({ label: 'Connect' }, connect(uses.id));
    expect(undoKind()?.done).toBe(false);
    expect(connections().map(({ typeId }) => typeId)).toEqual([
      FALLBACK_RELATIONSHIP_TYPE_ID,
      again.typeId,
    ]);
  });

  it('is merged when redo takes away its kind and the two are connected with the generic one', () => {
    const uses = addKind('uses');
    const { id } = transact({ label: 'Connect' }, connect(uses.id));
    const generic = transact({ label: 'Connect' }, connect());
    const board = transact({ label: 'Add board' }, (tx) => createBoard(tx, { name: 'Board' }));
    transact({ label: 'Hide' }, (tx) => setRelationshipsHidden(tx, board.id, [id], true));
    step((tx) => deleteRelationships(tx, [generic.id]), 'one');
    step((tx) => deleteRelationshipType(tx, uses.id));
    undo();
    undo('one');
    expect(redo()?.done).toBe(true);
    expect(state().relationshipTypes.has(uses.id)).toBe(false);
    expect(connections()).toEqual([generic]);
    expect(state().boards.get(board.id)?.hiddenRelationshipIds).toEqual([]);
  });

  it('gets its label back even if two tabs have drawn it twice', () => {
    const { id } = transact({ label: 'Connect' }, connect());
    step((tx) => tx.put('relationships', { ...tx.get('relationships', id)!, id: 'rel_twin' }));
    const undoLabel = step((tx) => updateRelationship(tx, id, { label: 'as a cache' }));
    expect(undoLabel()?.done).toBe(true);
    expect(connections().map(({ label }) => label)).toEqual(['', '']);
  });
});

describe('a record that returns', () => {
  it('does not refer to anything that was deleted in the meantime', () => {
    const { topic, records } = transact({ label: 'Add' }, (tx) => {
      const created = createTopic(tx, { name: 'Deleted later' });
      const topicIds = [created.id];
      const other = createTopic(tx, { name: 'Topic' });
      updateTopic(tx, other.id, { fundamentalConceptIds: [a.id, b.id] });
      return {
        topic: created,
        records: {
          topic: other.id,
          concept: createConcept(tx, { title: 'C', topicIds }).id,
          question: createQuestion(tx, { title: 'Why?', topicIds, conceptIds: [a.id] }).id,
          board: createBoard(tx, { name: 'Board', topicIds }).id,
        },
      };
    });
    const undoDeletion = step((tx) => {
      deleteTopic(tx, records.topic);
      deleteConcepts(tx, [records.concept]);
      deleteQuestions(tx, [records.question]);
      deleteBoard(tx, records.board);
    });
    step((tx) => {
      deleteTopic(tx, topic.id);
      deleteConcepts(tx, [a.id]);
    });
    expect(undoDeletion()?.done).toBe(true);
    const { topics, concepts, questions, boards } = state();
    expect(topics.get(records.topic)?.fundamentalConceptIds).toEqual([b.id]);
    expect(concepts.get(records.concept)?.topicIds).toEqual([]);
    expect(questions.get(records.question)).toMatchObject({ topicIds: [], conceptIds: [] });
    expect(boards.get(records.board)?.topicIds).toEqual([]);
  });

  it('is not filed under a topic again that was deleted in the meantime', () => {
    const topic = transact({ label: 'Add' }, (tx) => createTopic(tx, { name: 'Topic' }));
    step((tx) => updateConcepts(tx, [a.id], { topicIds: [topic.id] }));
    const undoFiling = step((tx) => updateConcepts(tx, [a.id], { topicIds: [], title: 'New' }));
    step((tx) => deleteTopic(tx, topic.id));
    undoFiling();
    expect(state().concepts.get(a.id)).toMatchObject({ title: 'A', topicIds: [] });
  });

  it('is on its board once, even if two tabs have added it at the same moment', () => {
    const node = transact({ label: 'Add' }, (tx) => {
      const board = createBoard(tx, { name: 'Board' });
      const added = addConceptToBoard(tx, board.id, a.id, { x: 0, y: 0 })!;
      tx.put('boardNodes', { ...added, id: 'nod_twin' });
      return added;
    });
    const nodes = () => [...state().boardNodes.values()];
    step((tx) => updateBoardNodes(tx, node.boardId, [{ id: node.id, x: 50 }]));
    undo();
    expect(nodes().map(({ id, x }) => [id, x])).toEqual([
      [node.id, 0],
      ['nod_twin', 0],
    ]);

    step((tx) => deleteConcepts(tx, [a.id]));
    expect(undo()?.done).toBe(true);
    expect(nodes()).toMatchObject([{ boardId: node.boardId, conceptId: a.id }]);
  });
});

describe('a rating', () => {
  let id: Id;
  beforeEach(() => {
    ({ id } = transact({ label: 'Add' }, (tx) => createQuestion(tx, { title: 'Why?' })));
  });
  const rate = (confidence: Confidence, scope?: string) =>
    transact({ label: 'Rate', scope }, (tx) => recordReview(tx, id, confidence))!;
  const setByHand = (confidence: Confidence) =>
    step((tx) => updateQuestions(tx, [id], { confidence }), 'elsewhere');
  const question = () => state().questions.get(id)!;
  /** What each review says, and what the question had before it. */
  const reviews = () =>
    [...state().questionReviews.values()]
      .toSorted((one, other) => one.reviewedAt.localeCompare(other.reviewedAt))
      .map(({ confidence, previousConfidence }) => [previousConfidence, confidence]);

  it('stays that of the last review when correcting the one before it is undone', () => {
    const first = rate(2);
    step((tx) => correctReview(tx, first, 4));
    rate(4, 'elsewhere');
    undo();
    expect(question().confidence).toBe(4);
    expect(reviews()).toEqual([
      [null, 2],
      [2, 4],
    ]);
    redo();
    expect(question().confidence).toBe(4);
    expect(reviews()).toEqual([
      [null, 4],
      [4, 4],
    ]);
  });

  it('goes back when its correction is undone, unless it was changed again', () => {
    const review = rate(2);
    const undoFirst = step((tx) => correctReview(tx, review, 4));
    undo();
    expect([question().confidence, reviews()]).toEqual([2, [[null, 2]]]);
    redo();
    expect([question().confidence, reviews()]).toEqual([4, [[null, 4]]]);

    step((tx) => correctReview(tx, review, 5));
    setByHand(4);
    undoFirst();
    expect([question().confidence, reviews()]).toEqual([4, [[null, 5]]]);
  });

  it('goes back to what was set by hand before it was corrected', () => {
    const review = rate(2);
    setByHand(5);
    step((tx) => correctReview(tx, review, 3));
    undo();
    expect([question().confidence, reviews()]).toEqual([5, [[null, 2]]]);
  });

  it('stays that of the last review when an earlier one comes back', () => {
    rate(2);
    const second = rate(4);
    step((tx) => removeReview(tx, second));
    vi.setSystemTime(Date.now() + 1000);
    rate(2, 'elsewhere');
    vi.useRealTimers();
    undo();
    expect(question()).toMatchObject({ confidence: 2, reviewCount: 3 });
  });
});

describe('an attempt', () => {
  let questionId: Id;
  let attemptId: Id;
  beforeEach(() => {
    const begin = (tx: Tx) => {
      questionId = createQuestion(tx, { title: 'Design Ticketmaster' }).id;
      attemptId = beginAttempt(tx, { questionId, plannedMinutes: 45 })!;
      updateAttempt(tx, attemptId, { documentId: 'doc_attempt', seconds: 1800 });
    };
    transact({ label: 'Begin' }, begin);
    clearHistory();
  });
  const attempt = () => state().attempts.get(attemptId);
  const rate = () => transact({ label: 'Rate' }, (tx) => rateAttempt(tx, attemptId, 2))!;

  it('is unfinished again when its rating is undone, and finished when that is done again', () => {
    const reviewId = rate();
    expect(attempt()?.reviewId).toBe(reviewId);
    undo();
    expect(attempt()).toMatchObject({ reviewId: null, documentId: 'doc_attempt', seconds: 1800 });
    expect(state().questions.get(questionId)).toMatchObject({ confidence: null, reviewCount: 0 });
    redo();
    expect(attempt()?.reviewId).toBe(reviewId);
    expect(state().questionReviews.has(reviewId)).toBe(true);
  });

  it('stays when its review is removed, and belongs to it again when that comes back', () => {
    const reviewId = rate();
    step((tx) => removeReview(tx, reviewId));
    expect(attempt()).toMatchObject({ reviewId: null, documentId: 'doc_attempt' });
    undo();
    expect(attempt()?.reviewId).toBe(reviewId);
  });

  it('goes and comes back with its question', () => {
    const before = [rate(), attempt()];
    step((tx) => deleteQuestions(tx, [questionId]));
    expect([state().attempts.size, state().questionReviews.size]).toEqual([0, 0]);
    undo();
    expect([attempt()?.reviewId, attempt()]).toEqual(before);
  });
});
