import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { replaceEntities, useEntities } from '@/data/entity-store';
import { emptySnapshot } from '@/data/snapshot';
import { transact } from '@/data/transactions';
import {
  addConceptToBoard,
  afterDeletion,
  changeRelationshipType,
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
  deleteQuestions,
  deleteRelationshipType,
  deleteSavedView,
  deleteTemplate,
  deleteTopic,
  EMPTY_QUESTION_FILTER,
  ensureFallbackRelationshipType,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  recordReview,
  removeNodesFromBoard,
  removeReview,
  reorder,
  reverseRelationship,
  setDates,
  setRelationshipsHidden,
  updateBoardNodes,
  updateConcepts,
  updateQuestions,
  updateRelationship,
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

  it('new views and topics go last, even when others were moved or deleted before', () => {
    const layout = {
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
});
