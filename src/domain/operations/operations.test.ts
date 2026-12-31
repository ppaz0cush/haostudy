import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { replaceEntities, useEntities } from '@/data/entity-store';
import { emptySnapshot } from '@/data/snapshot';
import { transact } from '@/data/transactions';
import {
  addConceptToBoard,
  afterDeletion,
  beginAttempt,
  changeRelationshipType,
  copyConcepts,
  correctReview,
  createBoard,
  createConcept,
  createQuestion,
  createRelationship,
  createRelationshipType,
  createSavedView,
  createTemplate,
  createTopic,
  deleteBoard,
  deleteConcepts,
  linkConcepts,
  deleteQuestions,
  deleteRelationshipType,
  deleteSavedView,
  deleteTemplate,
  deleteTopic,
  EMPTY_QUESTION_FILTER,
  ensureFallbackRelationshipType,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  pasteConcepts,
  recordReview,
  removeNodesFromBoard,
  removeReview,
  reorder,
  reverseRelationship,
  setDates,
  setRelationshipsHidden,
  updateAttempt,
  updateBoardNodes,
  updateConcepts,
  updateQuestions,
  updateRelationship,
  updateRelationshipType,
  updateSavedView,
  updateTopic,
  type CollectionName,
  type Id,
  type Tx,
} from '..';

const run = <T>(operation: (tx: Tx) => T): T => transact({ label: 'test' }, operation);
const state = () => useEntities.getState();

beforeEach(() => {
  replaceEntities(emptySnapshot().collections);
  run(ensureFallbackRelationshipType);
});

/** Redis and Kafka, connected, on two boards, with a question and a topic. */
const createSample = () =>
  run((tx) => {
    const topic = createTopic(tx, { name: 'Messaging' });
    const redis = createConcept(tx, { title: 'Redis', topicIds: [topic.id] });
    const kafka = createConcept(tx, { title: 'Kafka', topicIds: [topic.id] });
    const relationship = createRelationship(tx, { sourceId: redis.id, targetId: kafka.id })!;
    const boards = [createBoard(tx, { name: 'One' }), createBoard(tx, { name: 'Two' })] as const;
    const nodes = boards.map((board, index) =>
      addConceptToBoard(tx, board.id, redis.id, { x: index * 100, y: 0 }),
    );
    const question = createQuestion(tx, { title: 'Why?', conceptIds: [redis.id, kafka.id] });
    updateTopic(tx, topic.id, { fundamentalConceptIds: [redis.id] });
    return { topic, redis, kafka, relationship, boards, nodes, question };
  });

describe('linking a question to a concept', () => {
  const topicsOf = (id: Id) => state().questions.get(id)?.topicIds;

  it('adds the topics of the concept, which can be removed again', () => {
    const { topic, redis, kafka } = createSample();
    const other = run((tx) => createTopic(tx, { name: 'Interviews' }));
    const lua = run((tx) => createConcept(tx, { title: 'Lua' }));
    const { id } = run((tx) => createQuestion(tx, { title: 'How?', topicIds: [other.id] }));
    run((tx) => linkConcepts(tx, id, [redis.id]));
    expect(topicsOf(id)).toEqual([other.id, topic.id]);

    // Neither what is linked already nor what is unlinked brings the topic back or takes it away.
    run((tx) => updateQuestions(tx, [id], { topicIds: [] }));
    run((tx) => linkConcepts(tx, id, [redis.id, lua.id]));
    expect(topicsOf(id)).toEqual([]);
    run((tx) => linkConcepts(tx, id, [redis.id, lua.id, kafka.id]));
    expect(topicsOf(id)).toEqual([topic.id]);
    run((tx) => linkConcepts(tx, id, []));
    expect(topicsOf(id)).toEqual([topic.id]);
    expect(state().questions.get(id)?.conceptIds).toEqual([]);
  });
});

describe('shared concepts', () => {
  it('appear on several boards with independent positions', () => {
    const { nodes, boards } = createSample();
    run((tx) => updateBoardNodes(tx, boards[0].id, [{ id: nodes[0]!.id, x: 500 }]));
    expect(state().boardNodes.get(nodes[0]!.id)?.x).toBe(500);
    expect(state().boardNodes.get(nodes[1]!.id)?.x).toBe(100);
  });

  it('get only one node per board', () => {
    const { boards, redis, nodes } = createSample();
    const again = run((tx) => addConceptToBoard(tx, boards[0].id, redis.id, { x: 9, y: 9 }));
    expect(again?.id).toBe(nodes[0]!.id);
    expect(state().boardNodes.size).toBe(2);
  });

  it('survive removal from a board and deletion of a board', () => {
    const { boards, redis, nodes, relationship } = createSample();
    run((tx) => removeNodesFromBoard(tx, boards[0].id, [nodes[0]!.id]));
    run((tx) => deleteBoard(tx, boards[1].id));
    expect(state().boardNodes.size).toBe(0);
    expect(state().concepts.has(redis.id)).toBe(true);
    expect(state().relationships.has(relationship.id)).toBe(true);
  });

  it('take their nodes and connections with them when deleted, but no questions or topics', () => {
    const { redis, kafka, question, topic, boards, relationship } = createSample();
    run((tx) => setRelationshipsHidden(tx, boards[0].id, [relationship.id], true));
    run((tx) => deleteConcepts(tx, [redis.id]));
    expect(state().boardNodes.size).toBe(0);
    expect(state().relationships.size).toBe(0);
    expect(state().boards.get(boards[0].id)?.hiddenRelationshipIds).toEqual([]);
    expect(state().questions.get(question.id)?.conceptIds).toEqual([kafka.id]);
    expect(state().topics.get(topic.id)?.fundamentalConceptIds).toEqual([]);
  });

  it('cannot be placed on a board that does not exist', () => {
    const { redis } = createSample();
    expect(run((tx) => addConceptToBoard(tx, 'brd_gone', redis.id, { x: 0, y: 0 }))).toBeNull();
  });

  it('are not moved through another board', () => {
    const { boards, nodes } = createSample();
    run((tx) => updateBoardNodes(tx, boards[1].id, [{ id: nodes[0]!.id, x: 999 }]));
    expect(state().boardNodes.get(nodes[0]!.id)?.x).toBe(0);
  });
});

describe('concepts that are copied to another board', () => {
  const LOOK = { width: 200, height: 60, shape: 'diamond', color: 'red' } as const;
  /** Two connected concepts, 300 apart, on a board of their own, and another board. */
  function createBoards() {
    const { redis, kafka, relationship } = createSample();
    const [from, to] = run((tx) => [
      createBoard(
        tx,
        { name: 'From' },
        new Map([
          [redis.id, { x: 1000, y: 1000, ...LOOK }],
          [kafka.id, { x: 1300, y: 1100, ...LOOK }],
        ]),
      ),
      createBoard(tx, { name: 'To' }),
    ]);
    const nodesOn = (boardId: Id) =>
      [...state().boardNodes.values()].filter((node) => node.boardId === boardId);
    const copy = () => copyConcepts(state().boards.get(from.id)!, nodesOn(from.id));
    const placeOf = (conceptId: Id) => nodesOn(to.id).find((node) => node.conceptId === conceptId);
    return { redis, kafka, relationship, from, to, copy, nodesOn, placeOf };
  }

  it('stand there as they did, around the chosen point', () => {
    const { redis, kafka, to, copy, placeOf } = createBoards();
    const concepts = state().concepts.size;
    const pasted = run((tx) => pasteConcepts(tx, to.id, copy(), { x: 0, y: 0 }));
    expect(pasted).toMatchObject({ placed: [expect.any(String), expect.any(String)], present: [] });
    expect(placeOf(redis.id)).toMatchObject({ x: -250, y: -80, ...LOOK });
    expect(placeOf(kafka.id)).toMatchObject({ x: 50, y: 20, ...LOOK });
    expect(state().concepts.size).toBe(concepts);
  });

  it('move together to where they cover nothing', () => {
    const { redis, kafka, to, copy, placeOf } = createBoards();
    run((tx) => {
      const other = createConcept(tx, { title: 'Other' });
      addConceptToBoard(tx, to.id, other.id, { x: -80, y: -20 });
      pasteConcepts(tx, to.id, copy(), { x: 0, y: 0 });
    });
    const [first, second] = [placeOf(redis.id)!, placeOf(kafka.id)!];
    expect([second.x - first.x, second.y - first.y]).toEqual([300, 100]);
    expect(first.y > 22 || second.y + second.height < -20).toBe(true);
  });

  it('go beneath everything else without a point', () => {
    const { redis, kafka, to, copy, placeOf } = createBoards();
    run((tx) => pasteConcepts(tx, to.id, copy()));
    expect(placeOf(redis.id)).toMatchObject({ x: 0, y: 0 });
    run((tx) => removeNodesFromBoard(tx, to.id, [placeOf(kafka.id)!.id]));
    run((tx) => pasteConcepts(tx, to.id, copy()));
    expect(placeOf(kafka.id)).toMatchObject({ x: 0 });
    expect(placeOf(kafka.id)!.y).toBeGreaterThan(60);
  });

  it('stay where they are when they are there already, and what was deleted is left out', () => {
    const { redis, kafka, to, copy, placeOf } = createBoards();
    const copied = copy();
    run((tx) => addConceptToBoard(tx, to.id, redis.id, { x: 7, y: 8 }));
    const before = placeOf(redis.id)!;
    run((tx) => deleteConcepts(tx, [kafka.id]));
    const pasted = run((tx) => pasteConcepts(tx, to.id, copied, { x: 500, y: 500 }));
    expect(pasted).toEqual({ placed: [], present: [before.id], missing: 1 });
    expect(placeOf(redis.id)).toEqual(before);
  });

  it('take hidden connections along, but hide none that the other board shows', () => {
    const { redis, kafka, relationship, from, to, copy } = createBoards();
    const isHidden = () => state().boards.get(to.id)?.hiddenRelationshipIds;
    run((tx) => setRelationshipsHidden(tx, from.id, [relationship.id], true));
    run((tx) => {
      addConceptToBoard(tx, to.id, redis.id, { x: 0, y: 0 });
      addConceptToBoard(tx, to.id, kafka.id, { x: 0, y: 200 });
      pasteConcepts(tx, to.id, copy());
    });
    expect(isHidden()).toEqual([]);
    const other = run((tx) => createBoard(tx, { name: 'Other' }));
    run((tx) => pasteConcepts(tx, other.id, copy()));
    expect(state().boards.get(other.id)?.hiddenRelationshipIds).toEqual([relationship.id]);
  });
});

describe('what a deletion has done to the records that stay', () => {
  it('can be worked out from how they were before', () => {
    const { topic, redis, kafka, relationship, question } = createSample();
    const kind = run((tx) => createRelationshipType(tx, { name: 'feeds' }));
    run((tx) => changeRelationshipType(tx, relationship.id, kind.id));
    const before = {
      topic: state().topics.get(topic.id)!,
      question: state().questions.get(question.id)!,
      relationship: state().relationships.get(relationship.id)!,
      kafka: state().concepts.get(kafka.id)!,
    };
    run((tx) => {
      deleteRelationshipType(tx, kind.id);
      deleteConcepts(tx, [redis.id]);
    });
    const isDeleted = (collection: CollectionName, id: Id) => !state()[collection].has(id);
    expect(afterDeletion('topics', before.topic, isDeleted).fundamentalConceptIds).toEqual([]);
    expect(afterDeletion('questions', before.question, isDeleted).conceptIds).toEqual([kafka.id]);
    expect(afterDeletion('relationships', before.relationship, isDeleted).typeId).toBe(
      FALLBACK_RELATIONSHIP_TYPE_ID,
    );
    expect(afterDeletion('concepts', before.kafka, isDeleted)).toEqual(before.kafka);
  });
});

describe('relationships', () => {
  it('reject self references and return the existing duplicate', () => {
    const { redis, kafka, relationship } = createSample();
    expect(
      run((tx) => createRelationship(tx, { sourceId: redis.id, targetId: redis.id })),
    ).toBeNull();
    // The generic type is undirected, so the opposite order is the same connection.
    const opposite = run((tx) =>
      createRelationship(tx, { sourceId: kafka.id, targetId: redis.id }),
    );
    expect(opposite?.id).toBe(relationship.id);
  });

  it('merge when reversing or retyping makes them identical to another one', () => {
    const { redis, kafka, relationship } = createSample();
    const uses = run((tx) => createRelationshipType(tx, { name: 'uses' }));
    const [there, back] = run((tx) => [
      createRelationship(tx, { sourceId: redis.id, targetId: kafka.id, typeId: uses.id })!,
      createRelationship(tx, { sourceId: kafka.id, targetId: redis.id, typeId: uses.id })!,
    ]);
    run((tx) => reverseRelationship(tx, back.id));
    expect(state().relationships.has(back.id)).toBe(false);
    // Whoever retypes it goes on with the connection that remains.
    expect(run((tx) => changeRelationshipType(tx, there.id, FALLBACK_RELATIONSHIP_TYPE_ID))).toBe(
      relationship.id,
    );
    expect([...state().relationships.keys()]).toEqual([relationship.id]);
  });

  it('merge when their direction no longer tells them apart', () => {
    const { redis, kafka } = createSample();
    const uses = run((tx) => createRelationshipType(tx, { name: 'uses' }));
    const [there, back] = run((tx) => [
      createRelationship(tx, { sourceId: redis.id, targetId: kafka.id, typeId: uses.id })!,
      createRelationship(tx, { sourceId: kafka.id, targetId: redis.id, typeId: uses.id })!,
    ]);
    run((tx) => updateRelationship(tx, back.id, { directed: false }));
    expect(state().relationships.has(there.id)).toBe(true);
    expect(state().relationships.has(back.id)).toBe(false);
  });

  it('stay when they are changed into what they are already', () => {
    const { relationship } = createSample();
    const { sourceId, targetId, typeId, directed } = relationship;
    run((tx) => updateRelationship(tx, relationship.id, { sourceId, targetId, typeId, directed }));
    run((tx) => changeRelationshipType(tx, relationship.id, typeId));
    expect(state().relationships.get(relationship.id)).toMatchObject({
      sourceId,
      targetId,
      typeId,
    });
  });

  it('get the direction that is usual for their new kind', () => {
    const { relationship } = createSample();
    const uses = run((tx) => createRelationshipType(tx, { name: 'uses' }));
    run((tx) => changeRelationshipType(tx, relationship.id, uses.id));
    expect(state().relationships.get(relationship.id)).toMatchObject({
      typeId: uses.id,
      directed: true,
    });
  });

  it('compare only the result of several changes with the other connections', () => {
    const { redis, kafka, relationship } = createSample();
    const uses = run((tx) => createRelationshipType(tx, { name: 'uses' }));
    const there = run((tx) =>
      createRelationship(tx, { sourceId: redis.id, targetId: kafka.id, typeId: uses.id }),
    )!;
    // Only the new kind would make it equal to the other connection, but its direction changes as well.
    const patch = { typeId: uses.id, directed: true, sourceId: kafka.id, targetId: redis.id };
    expect(run((tx) => updateRelationship(tx, relationship.id, patch))).toBe(relationship.id);
    expect(state().relationships.get(relationship.id)).toMatchObject(patch);
    const back = { sourceId: redis.id, targetId: kafka.id };
    expect(run((tx) => updateRelationship(tx, relationship.id, back))).toBe(there.id);
    expect([...state().relationships.keys()]).toEqual([there.id]);
  });

  it('fall back to the generic type when their type is deleted', () => {
    const { redis, kafka, boards } = createSample();
    const [type, relationship] = run((tx) => {
      const created = createRelationshipType(tx, { name: 'uses' });
      const other = createConcept(tx, { title: 'Lua' });
      return [
        created,
        createRelationship(tx, { sourceId: redis.id, targetId: other.id, typeId: created.id })!,
      ] as const;
    });
    // These two are connected with the generic type already.
    const doubled = run((tx) =>
      createRelationship(tx, { sourceId: kafka.id, targetId: redis.id, typeId: type.id }),
    )!;
    run((tx) => setRelationshipsHidden(tx, boards[0].id, [doubled.id], true));
    run((tx) => deleteRelationshipType(tx, type.id));
    expect(state().relationships.has(doubled.id)).toBe(false);
    expect(state().boards.get(boards[0].id)?.hiddenRelationshipIds).toEqual([]);
    run((tx) => deleteRelationshipType(tx, FALLBACK_RELATIONSHIP_TYPE_ID));
    expect(state().relationships.get(relationship.id)?.typeId).toBe(FALLBACK_RELATIONSHIP_TYPE_ID);
    expect(state().relationshipTypes.size).toBe(1);
  });

  it('leave the generic type as the user has changed it, whenever a workspace is loaded', () => {
    run((tx) => updateRelationshipType(tx, FALLBACK_RELATIONSHIP_TYPE_ID, { name: 'belongs to' }));
    run(ensureFallbackRelationshipType);
    expect(state().relationshipTypes.get(FALLBACK_RELATIONSHIP_TYPE_ID)?.name).toBe('belongs to');
  });
});

it('changing a part of a record leaves the rest as it is, and says when it was', () => {
  vi.useFakeTimers();
  const { topic, relationship, question, redis } = createSample();
  const layout = {
    display: 'table' as const,
    sorting: [],
    hiddenColumns: [],
    columnOrder: [],
    columnWidths: {},
    groupBy: null,
  };
  const view = run((tx) =>
    createSavedView(tx, { scope: 'questions', name: 'A', filter: EMPTY_QUESTION_FILTER, layout }),
  );
  const uses = run((tx) => createRelationshipType(tx, { name: 'uses', inverseName: 'used by' }));
  const before = state();
  vi.advanceTimersByTime(1000);
  const change = { updatedAt: new Date().toISOString() };
  run((tx) => {
    updateTopic(tx, topic.id, { name: 'Queues' });
    updateSavedView(tx, view.id, { name: 'B' });
    updateRelationshipType(tx, uses.id, { name: 'needs' });
    updateRelationship(tx, relationship.id, { label: 'often' });
    updateConcepts(tx, [redis.id], { description: 'Fast' });
    updateQuestions(tx, [question.id], { note: 'Hard' });
  });
  const was = <K extends CollectionName>(collection: K, id: Id) => before[collection].get(id);
  expect(state().topics.get(topic.id)).toEqual({
    ...was('topics', topic.id),
    ...change,
    name: 'Queues',
  });
  expect(state().savedViews.get(view.id)).toEqual({ ...view, ...change, name: 'B' });
  expect(state().relationshipTypes.get(uses.id)).toEqual({ ...uses, ...change, name: 'needs' });
  expect(state().relationships.get(relationship.id)).toEqual({
    ...relationship,
    ...change,
    label: 'often',
  });
  expect(state().concepts.get(redis.id)).toEqual({ ...redis, ...change, description: 'Fast' });
  expect(state().questions.get(question.id)).toEqual({ ...question, ...change, note: 'Hard' });
  vi.useRealTimers();
});

describe('dates set by hand', () => {
  const dates = (id: string) => {
    const { createdAt, updatedAt } = state().concepts.get(id)!;
    return { createdAt, updatedAt };
  };
  const NOW = '2026-06-10T10:05:30.000Z';
  beforeEach(() => void vi.useFakeTimers({ now: new Date(NOW) }));
  afterEach(() => void vi.useRealTimers());

  it('last until the next edit', () => {
    const { redis } = createSample();
    const chosen = { createdAt: '2020-01-01T08:00:00.000Z', updatedAt: '2021-01-01T08:00:00.000Z' };
    const byHand = { label: 'Change dates', restoresDates: true };
    expect(transact(byHand, (tx) => setDates(tx, 'concepts', redis.id, chosen))).toBe(true);
    expect(dates(redis.id)).toEqual(chosen);
    run((tx) => updateConcepts(tx, [redis.id], { title: 'Redis 8' }));
    expect(dates(redis.id)).toEqual({ ...chosen, updatedAt: NOW });
  });

  it('are refused when they are in the future, reversed or no dates', () => {
    const { redis } = createSample();
    for (const patch of [
      { updatedAt: '2026-06-10T10:06:00.000Z' },
      { updatedAt: '2026-06-10T10:04:00.000Z' },
      { createdAt: '' },
    ]) {
      expect(run((tx) => setDates(tx, 'concepts', redis.id, patch))).toBe(false);
    }
    expect(dates(redis.id)).toEqual({ createdAt: NOW, updatedAt: NOW });
  });

  it('may lie in the same minute, because seconds cannot be chosen', () => {
    const { redis } = createSample();
    const updatedAt = '2026-06-10T10:05:00.000Z';
    expect(run((tx) => setDates(tx, 'concepts', redis.id, { updatedAt }))).toBe(true);
    expect(dates(redis.id)).toEqual({ createdAt: NOW, updatedAt: NOW });
  });
});

describe('an attempt', () => {
  it('that was opened by accident is used for the next one, and one with work in it stays', () => {
    const { question } = createSample();
    const begin = (plannedMinutes: number | null) =>
      run((tx) => beginAttempt(tx, { questionId: question.id, plannedMinutes }))!;
    const first = begin(45);
    run((tx) => updateAttempt(tx, first, { seconds: 20 }));
    expect(begin(null)).toBe(first);
    expect(state().attempts.get(first)).toMatchObject({ plannedMinutes: null, seconds: 0 });

    run((tx) => updateAttempt(tx, first, { documentId: 'doc_1' }));
    const second = begin(45);
    expect(second).not.toBe(first);
    run((tx) => updateAttempt(tx, second, { seconds: 600 }));
    expect([first, second]).not.toContain(begin(45));
    expect(state().attempts.size).toBe(3);
  });
});

describe('questions and topics', () => {
  it('records reviews as history without counting them as an edit', () => {
    const { question } = createSample();
    run((tx) => recordReview(tx, question.id, 2));
    run((tx) => recordReview(tx, question.id, 4));
    const updated = state().questions.get(question.id)!;
    expect(updated).toMatchObject({ confidence: 4, reviewCount: 2, updatedAt: question.updatedAt });
    expect([...state().questionReviews.values()].map((r) => r.previousConfidence)).toEqual([
      null,
      2,
    ]);
    run((tx) => deleteQuestions(tx, [question.id]));
    expect(state().questionReviews.size).toBe(0);
  });

  it('corrects or removes one particular review, not simply the latest', () => {
    vi.useFakeTimers();
    const { question } = createSample();
    const review = (confidence: 1 | 2 | 3 | 4 | 5) => {
      vi.advanceTimersByTime(1000);
      return run((tx) => recordReview(tx, question.id, confidence))!;
    };
    const [first, second] = [review(2), review(4)];
    const current = () => state().questions.get(question.id);

    run((tx) => correctReview(tx, first, 1));
    expect(state().questionReviews.get(first)?.confidence).toBe(1);
    expect(current()?.confidence).toBe(4);
    run((tx) => correctReview(tx, second, 5));
    expect(current()?.confidence).toBe(5);

    run((tx) => removeReview(tx, first));
    expect(current()).toMatchObject({ confidence: 5, reviewCount: 1 });
    // It leaves no trace: this is how it was before both.
    run((tx) => removeReview(tx, second));
    expect(current()).toMatchObject({ confidence: null, reviewCount: 0, lastReviewedAt: null });
    expect(run((tx) => correctReview(tx, second, 3))).toBe(false);
    vi.useRealTimers();
  });

  it('keeps a confidence that was set by hand when a review next to it is taken back', () => {
    vi.useFakeTimers();
    const { question } = createSample();
    const setByHand = (confidence: 1 | 5) =>
      run((tx) => updateQuestions(tx, [question.id], { confidence }));
    const first = run((tx) => recordReview(tx, question.id, 2))!;
    setByHand(5);
    vi.advanceTimersByTime(1000);
    const second = run((tx) => recordReview(tx, question.id, 3))!;
    run((tx) => removeReview(tx, first));
    run((tx) => removeReview(tx, second));
    expect(state().questions.get(question.id)?.confidence).toBe(5);

    const third = run((tx) => recordReview(tx, question.id, 4))!;
    setByHand(1);
    run((tx) => removeReview(tx, third));
    expect(state().questions.get(question.id)?.confidence).toBe(1);
    vi.useRealTimers();
  });

  it('takes back the last review, also when the clock was set back before it', () => {
    vi.useFakeTimers();
    const { question } = createSample();
    run((tx) => recordReview(tx, question.id, 2));
    vi.setSystemTime(Date.now() - 60_000);
    const last = run((tx) => recordReview(tx, question.id, 5))!;
    run((tx) => removeReview(tx, last));
    expect(state().questions.get(question.id)).toMatchObject({ confidence: 2, reviewCount: 1 });
    vi.useRealTimers();
  });

  it('goes by the time of reviews, not by the order in which they came into the store', () => {
    vi.useFakeTimers();
    const { question } = createSample();
    const first = run((tx) => recordReview(tx, question.id, 2))!;
    vi.advanceTimersByTime(1000);
    const last = run((tx) => recordReview(tx, question.id, 5))!;
    const { reviewedAt } = state().questionReviews.get(last)!;
    expect(reviewedAt).toBe(new Date().toISOString());
    // Undo puts what was taken away behind everything else.
    const returned = state().questionReviews.get(first)!;
    run((tx) => tx.remove('questionReviews', first));
    run((tx) => tx.put('questionReviews', returned));
    run((tx) => correctReview(tx, first, 1));
    expect(state().questions.get(question.id)).toMatchObject({
      confidence: 5,
      lastReviewedAt: reviewedAt,
    });
    run((tx) => removeReview(tx, last));
    expect(state().questions.get(question.id)).toMatchObject({
      confidence: 1,
      lastReviewedAt: returned.reviewedAt,
    });
    vi.useRealTimers();
  });

  it('corrects a review only right after rating, unless someone went back to it', () => {
    vi.useFakeTimers();
    const { question } = createSample();
    const id = run((tx) => recordReview(tx, question.id, 2))!;
    vi.advanceTimersByTime(4 * 60_000);
    expect(run((tx) => correctReview(tx, id, 3))).toBe(true);
    vi.advanceTimersByTime(2 * 60_000);
    expect(run((tx) => correctReview(tx, id, 4))).toBe(false);
    expect(state().questionReviews.get(id)?.confidence).toBe(3);
    expect(run((tx) => correctReview(tx, id, 5, { atAnyTime: true }))).toBe(true);
    expect(state().questions.get(question.id)).toMatchObject({ confidence: 5, reviewCount: 1 });
    vi.useRealTimers();
  });

  it('a new topic is what somebody has entered', () => {
    const draft = { description: 'Caches', color: 'red', fundamentalConceptIds: ['a'] } as const;
    expect(run((tx) => createTopic(tx, { ...draft, name: ' Redis ' }))).toMatchObject({
      ...draft,
      name: 'Redis',
    });
  });

  it('new views and topics go last, even when others were moved or deleted before', () => {
    const layout = {
      display: 'table' as const,
      sorting: [],
      hiddenColumns: [],
      columnOrder: [],
      columnWidths: {},
      groupBy: null,
    };
    const addView = (name: string) =>
      run((tx) =>
        createSavedView(tx, { scope: 'questions', name, filter: EMPTY_QUESTION_FILTER, layout }),
      ).id;
    const inOrder = (records: Iterable<{ name: string; order: number }>) =>
      [...records].toSorted((a, b) => a.order - b.order).map(({ name }) => name);

    const [first, second, third] = [addView('first'), addView('second'), addView('third')];
    run((tx) => reorder(tx, 'savedViews', [third, second, first]));
    run((tx) => deleteSavedView(tx, third));
    addView('new');
    expect(inOrder(state().savedViews.values())).toEqual(['second', 'first', 'new']);

    const topics = ['Redis', 'Kafka', 'Zookeeper'].map((name) =>
      run((tx) => createTopic(tx, { name })),
    );
    run((tx) => deleteTopic(tx, topics[0]!.id));
    run((tx) => createTopic(tx, { name: 'Java' }));
    expect(inOrder(state().topics.values())).toEqual(['Kafka', 'Zookeeper', 'Java']);

    const templates = ['Design problem', 'Pattern', 'Story'].map((name) =>
      run((tx) => createTemplate(tx, { name })),
    );
    run((tx) => deleteTemplate(tx, templates[0]!.id));
    run((tx) => createTemplate(tx, { name: ' Coding problem ' }));
    expect(inOrder(state().templates.values())).toEqual(['Pattern', 'Story', 'Coding problem']);
  });

  it('deleting a topic keeps what was filed under it', () => {
    const { topic, redis } = createSample();
    run((tx) => deleteTopic(tx, topic.id));
    expect(state().concepts.get(redis.id)?.topicIds).toEqual([]);
  });

  it('a template keeps the topics that are left when one of them is deleted', () => {
    const [java, spring] = ['Java', 'Spring'].map((name) => run((tx) => createTopic(tx, { name })));
    const { id } = run((tx) =>
      createTemplate(tx, { name: 'Library', topicIds: [java!.id, spring!.id] }),
    );
    run((tx) => deleteTopic(tx, java!.id));
    expect(state().templates.get(id)?.topicIds).toEqual([spring!.id]);
  });
});
