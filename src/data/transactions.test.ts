import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addConceptToBoard,
  createBoard,
  createConcept,
  createQuestion,
  createRelationship,
  createRelationshipType,
  createTopic,
  deleteBoard,
  deleteConcepts,
  ensureFallbackRelationshipType,
  recordReview,
  removeNodesFromBoard,
  removeReview,
  setDates,
  updateBoard,
  updateBoardNodes,
  updateConcepts,
  updateQuestions,
  updateTopic,
  type Tx,
} from '@/domain';
import { replaceEntities, useEntities } from './entity-store';
import { emptySnapshot } from './snapshot';
import { addConcept, addQuestion } from './testing';
import {
  APP_SCOPE,
  boardScope,
  clearHistory,
  redo,
  transact,
  undo,
  undoHandle,
  type UndoResult,
} from './transactions';

const state = () => useEntities.getState();
const concept = (id: string) => state().concepts.get(id);
const rename = (id: string, title: string, scope?: string) =>
  transact({ label: 'Rename', scope }, (tx) => updateConcepts(tx, [id], { title }));

beforeEach(() => {
  replaceEntities(emptySnapshot().collections);
  transact({ label: 'setup' }, (tx) => ensureFallbackRelationshipType(tx));
  clearHistory();
});

describe('transact', () => {
  it('publishes one update for the whole operation', () => {
    let updates = 0;
    const stop = useEntities.subscribe(() => updates++);
    transact({ label: 'Add two' }, (tx) => {
      createConcept(tx, { title: 'A' });
      createConcept(tx, { title: 'B' });
    });
    stop();
    expect(updates).toBe(1);
    expect(state().concepts.size).toBe(2);
  });

  it('changes nothing when the operation throws', () => {
    expect(() =>
      transact({ label: 'Broken' }, (tx) => {
        createConcept(tx, { title: 'A' });
        throw new Error('stop');
      }),
    ).toThrow('stop');
    expect(state().concepts.size).toBe(0);
    expect(undo()).toBeNull();
  });
});

describe('undo and redo', () => {
  it('restores a deleted concept with its nodes, connections and question links', () => {
    const redis = addConcept('Redis');
    const lua = addConcept('Lua');
    const question = addQuestion('Why?', { conceptIds: [redis.id] });
    transact({ label: 'Connect' }, (tx) => {
      const board = createBoard(tx, { name: 'Board' });
      addConceptToBoard(tx, board.id, redis.id, { x: 1, y: 2 });
      createRelationship(tx, { sourceId: redis.id, targetId: lua.id });
    });
    transact({ label: 'Delete concept' }, (tx) => deleteConcepts(tx, [redis.id]));
    expect(undo()).toEqual({ label: 'Delete concept', done: true });
    expect(concept(redis.id)?.title).toBe('Redis');
    expect(state().boardNodes.size).toBe(1);
    expect(state().relationships.size).toBe(1);
    expect(state().questions.get(question.id)?.conceptIds).toEqual([redis.id]);
    expect(redo()).toEqual({ label: 'Delete concept', done: true });
    expect(concept(redis.id)).toBeUndefined();
    expect(state().relationships.size).toBe(0);
  });

  it('keeps separate histories per board', () => {
    const redis = addConcept('Redis');
    rename(redis.id, 'Redis on board', boardScope('one'));
    addConcept('Kafka');
    expect(undo(boardScope('two'))).toBeNull();
    expect(undo(boardScope('one'))).toEqual({ label: 'Rename', done: true });
    expect(concept(redis.id)?.title).toBe('Redis');
    expect(state().concepts.size).toBe(2);
  });

  it('does not overwrite a later edit of the same field', () => {
    const redis = addConcept('Redis');
    rename(redis.id, 'Renamed on board', boardScope('one'));
    rename(redis.id, 'Renamed in panel');
    const renamed = concept(redis.id);
    expect(undo(boardScope('one'))).toEqual({ label: 'Rename', done: false });
    expect(concept(redis.id)).toBe(renamed);
    // What was not taken back cannot be done again.
    expect(redo(boardScope('one'))).toBeNull();
  });

  it('goes on with the step before after "Undo" in a message has taken back the latest one', () => {
    const redis = addConcept('Redis');
    rename(redis.id, 'Redis 7');
    rename(redis.id, 'Redis 8');
    expect(undoHandle()()).toEqual({ label: 'Rename', done: true });
    expect(concept(redis.id)?.title).toBe('Redis 7');
    expect(undo()).toEqual({ label: 'Rename', done: true });
    expect(concept(redis.id)?.title).toBe('Redis');
  });

  it('keeps list items that were added after the undone change', () => {
    const [a, b, c] = transact({ label: 'Add topics' }, (tx) =>
      (['A', 'B', 'C'] as const).map((name) => createTopic(tx, { name }).id),
    ) as [string, string, string];
    const redis = addConcept('Redis', { topicIds: [a, b] });
    transact({ label: 'Remove topic' }, (tx) => updateConcepts(tx, [redis.id], { topicIds: [b] }));
    const undoRemoval = undoHandle();
    transact({ label: 'Add topic' }, (tx) => updateConcepts(tx, [redis.id], { topicIds: [b, c] }));
    undoRemoval();
    expect(concept(redis.id)?.topicIds).toEqual([b, c, a]);
  });

  it('takes back nothing for an action that changed nothing', () => {
    const redis = addConcept('Redis');
    rename(redis.id, 'Redis 8');
    // For example adding a concept to a board that contains it already.
    transact({ label: 'Add to board' }, () => null);
    expect(undoHandle()()).toBeNull();
    expect(concept(redis.id)?.title).toBe('Redis 8');
    expect(undo()).toEqual({ label: 'Rename', done: true });
  });

  it('leaves out an action that would only set new dates', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const redis = addConcept('Redis');
    const { board, node } = transact({ label: 'Board' }, (tx) => {
      const created = createBoard(tx, { name: 'Board' });
      return { board: created, node: addConceptToBoard(tx, created.id, redis.id, { x: 5, y: 5 })! };
    });
    const scope = boardScope(board.id);
    vi.advanceTimersByTime(60_000);
    // For example arranging what has been arranged already.
    transact({ label: 'Arrange', scope }, (tx) =>
      updateBoardNodes(tx, board.id, [{ id: node.id, x: 5, y: 5 }]),
    );
    expect(undo(scope)).toBeNull();
    expect(state().boardNodes.get(node.id)).toEqual(node);
    expect(state().boards.get(board.id)?.updatedAt).toBe(node.updatedAt);

    // Writing in a document only dates its owner.
    transact({ label: 'Edit document', undoable: false }, (tx) =>
      updateConcepts(tx, [redis.id], {}),
    );
    expect(concept(redis.id)!.updatedAt > redis.updatedAt).toBe(true);
    vi.useRealTimers();
  });

  it('brings back the dates from before they were set by hand, unless edited since', () => {
    const created = addConcept('Redis');
    const chosen = { createdAt: '2020-01-01T00:00:00.000Z', updatedAt: '2020-02-01T00:00:00.000Z' };
    const setByHand = () => {
      transact({ label: 'Change dates', restoresDates: true }, (tx) =>
        setDates(tx, 'concepts', created.id, chosen),
      );
      return undoHandle();
    };
    setByHand();
    expect(concept(created.id)).toMatchObject(chosen);
    undo();
    expect(concept(created.id)).toMatchObject({
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    });
    // For the storage this is a new change, whatever the dates say.
    expect(concept(created.id)?.datesSetAt).not.toBeNull();
    redo();
    expect(concept(created.id)).toMatchObject(chosen);

    const undoDates = setByHand();
    rename(created.id, 'Edited');
    const edited = concept(created.id)!;
    undoDates();
    expect(concept(created.id)?.updatedAt).toBe(edited.updatedAt);
  });

  it('merges a continuous interaction into one step', () => {
    const redis = addConcept('Redis');
    const { board, node } = transact({ label: 'Board' }, (tx) => {
      const created = createBoard(tx, { name: 'Board' });
      return { board: created, node: addConceptToBoard(tx, created.id, redis.id, { x: 0, y: 0 })! };
    });
    const scope = boardScope(board.id);
    for (const x of [10, 20, 30]) {
      transact({ label: 'Move', scope, mergeKey: 'nudge' }, (tx) =>
        updateBoardNodes(tx, board.id, [{ id: node.id, x }]),
      );
    }
    undo(scope);
    expect(state().boardNodes.get(node.id)?.x).toBe(0);
    redo(scope);
    expect(state().boardNodes.get(node.id)?.x).toBe(30);

    // To the right and back again leaves nothing to undo but the step before.
    for (const x of [40, 30]) {
      transact({ label: 'Move', scope, mergeKey: 'back' }, (tx) =>
        updateBoardNodes(tx, board.id, [{ id: node.id, x }]),
      );
    }
    undo(scope);
    expect(state().boardNodes.get(node.id)?.x).toBe(0);
  });

  it('ends an interaction with a pause, however long it lasts', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const redis = addConcept('Redis');
    const type = (title: string, afterSeconds: number) => {
      vi.advanceTimersByTime(afterSeconds * 1000);
      transact({ label: 'Rename', mergeKey: 'title' }, (tx) =>
        updateConcepts(tx, [redis.id], { title }),
      );
    };
    for (const title of ['Redis C', 'Redis Cl', 'Redis Clu', 'Redis Cluster']) type(title, 0.8);
    type('Redis Cluster 8', 60);
    undo();
    expect(concept(redis.id)?.title).toBe('Redis Cluster');
    undo();
    expect(concept(redis.id)?.title).toBe('Redis');
    vi.useRealTimers();
  });

  it('does not merge over a change in between that is no step', () => {
    const { id } = addQuestion('Why?');
    const typeNote = (note: string) =>
      transact({ label: 'Edit note', mergeKey: 'note' }, (tx) =>
        updateQuestions(tx, [id], { note }),
      );
    typeNote('First');
    typeNote('First thought');
    transact({ label: 'Write answer', undoable: false }, (tx) =>
      updateQuestions(tx, [id], { answerDocumentId: 'doc_1' }),
    );
    typeNote('Second thought');
    undo();
    expect(state().questions.get(id)).toMatchObject({
      note: 'First thought',
      answerDocumentId: 'doc_1',
    });
    undo();
    expect(state().questions.get(id)).toMatchObject({ note: '', answerDocumentId: 'doc_1' });
  });

  it('does not merge over a step of another history', () => {
    const [redis, kafka] = [addConcept('Redis'), addConcept('Kafka')];
    const { board, nodes } = transact({ label: 'Board' }, (tx) => {
      const created = createBoard(tx, { name: 'Board' });
      const add = (id: string) => addConceptToBoard(tx, created.id, id, { x: 0, y: 0 })!;
      return { board: created, nodes: [add(redis.id), add(kafka.id)] };
    });
    const scope = boardScope(board.id);
    const nudge = (id: string) =>
      transact({ label: 'Move', scope, mergeKey: 'nudge' }, (tx) =>
        updateBoardNodes(tx, board.id, [{ id, x: 8 }]),
      );
    nudge(nodes[0]!.id);
    transact({ label: 'Delete concept' }, (tx) => deleteConcepts(tx, [redis.id]));
    nudge(nodes[1]!.id);
    for (const label of ['Move', 'Delete concept', 'Move']) {
      expect(undo([APP_SCOPE, scope])).toEqual({ label, done: true });
    }
    expect(nodes.map(({ id }) => state().boardNodes.get(id)?.x)).toEqual([0, 0]);
  });
});

describe('undoing that something was created', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
  afterEach(() => void vi.useRealTimers());

  const BOARD = boardScope('open');
  /** Runs a step a minute after the one before, so that every edit has a date of its own. */
  function step<T>(label: string, operation: (tx: Tx) => T, scope?: string): T {
    vi.advanceTimersByTime(60_000);
    return transact({ label, scope }, operation);
  }
  const boardWithTwo = () =>
    step('Create board', (tx) => {
      const ids = ['A', 'B'].map((title) => createConcept(tx, { title }).id);
      return createBoard(tx, { name: 'Board' }, new Map(ids.map((id, x) => [id, { x, y: 0 }])));
    });
  const nodesOf = (boardId: string) =>
    [...state().boardNodes.values()].filter((node) => node.boardId === boardId);

  it('is possible after the later steps have been undone one by one', () => {
    const topic = step('Create topic', (tx) => createTopic(tx, { name: 'Redis' }));
    const created = step('Create concept', (tx) => createConcept(tx, { title: 'New' }));
    step('Rename', (tx) => updateConcepts(tx, [created.id], { title: 'Lua' }));
    step('Set topics', (tx) => updateConcepts(tx, [created.id], { topicIds: [topic.id] }));
    const undone = [undo(), undo(), undo(), undo()];
    expect(undone.map((result) => result?.done)).toEqual([true, true, true, true]);
    expect([state().concepts.size, state().topics.size]).toEqual([0, 0]);
  });

  it('keeps a question whose answer was written since, and says so', () => {
    const question = step('Add question', (tx) => createQuestion(tx, { title: 'Why?' }));
    transact({ label: 'Write answer', undoable: false }, (tx) =>
      updateQuestions(tx, [question.id], { answerDocumentId: 'doc_1' }),
    );
    expect(undoHandle()()).toEqual({ label: 'Add question', done: false });
    expect(undo()).toEqual({ label: 'Add question', done: false });
    expect(state().questions.get(question.id)?.answerDocumentId).toBe('doc_1');
    // It does not stand in the way of older steps.
    expect(undo()).toBeNull();
  });

  const conceptIn = (use: (tx: Tx, id: string) => unknown) => ({
    create: (tx: Tx) => createConcept(tx, { title: 'New' }).id,
    use,
  });
  const topicOf = (use: (tx: Tx, topicIds: string[]) => unknown) => ({
    create: (tx: Tx) => createTopic(tx, { name: 'New' }).id,
    use: (tx: Tx, id: string) => use(tx, [id]),
  });
  it.each([
    [
      'a concept on a board',
      conceptIn((tx, id) => createBoard(tx, { name: 'B' }, new Map([[id, { x: 0, y: 0 }]]))),
    ],
    [
      'a connected concept',
      conceptIn((tx, sourceId) =>
        createRelationship(tx, { sourceId, targetId: createConcept(tx, { title: 'Other' }).id }),
      ),
    ],
    [
      'a concept that a question is about',
      conceptIn((tx, id) => createQuestion(tx, { title: 'Why?', conceptIds: [id] })),
    ],
    [
      'a fundamental of a topic',
      conceptIn((tx, id) =>
        updateTopic(tx, createTopic(tx, { name: 'Redis' }).id, { fundamentalConceptIds: [id] }),
      ),
    ],
    [
      'the topic of a concept',
      topicOf((tx, topicIds) => createConcept(tx, { title: 'A', topicIds })),
    ],
    [
      'the topic of a question',
      topicOf((tx, topicIds) => createQuestion(tx, { title: 'Why?', topicIds })),
    ],
    ['the topic of a board', topicOf((tx, topicIds) => createBoard(tx, { name: 'B', topicIds }))],
    [
      'a kind that a connection has',
      {
        create: (tx: Tx) => createRelationshipType(tx, { name: 'New' }).id,
        use: (tx: Tx, typeId: string) => {
          const [sourceId, targetId] = ['A', 'B'].map((title) => createConcept(tx, { title }).id);
          createRelationship(tx, { sourceId: sourceId!, targetId: targetId!, typeId });
        },
      },
    ],
    [
      'a question that was rated',
      {
        create: (tx: Tx) => createQuestion(tx, { title: 'Why?' }).id,
        use: (tx: Tx, id: string) => recordReview(tx, id, 4),
      },
    ],
  ])('keeps %s', (_, { create, use }) => {
    const id = step('Create', create);
    const undoCreate = undoHandle();
    step('Use', (tx) => use(tx, id));
    const before = state();
    expect(undoCreate()).toEqual({ label: 'Create', done: false });
    expect(state()).toEqual(before);

    undo();
    expect(undo()).toEqual({ label: 'Create', done: true });
    const collections = Object.values(state()) as ReadonlyMap<string, unknown>[];
    expect(collections.some((records) => records.has(id))).toBe(false);
  });

  it('takes back a rating although another tab has taken back the one before it', () => {
    const { id } = addQuestion('Why?');
    const earlier = step('Rate', (tx) => recordReview(tx, id, 2)!);
    step('Rate', (tx) => recordReview(tx, id, 4));
    transact({ label: 'From another tab', undoable: false }, (tx) => removeReview(tx, earlier));
    expect(undo()).toEqual({ label: 'Rate', done: true });
    expect(state().questions.get(id)).toMatchObject({ confidence: null, reviewCount: 0 });
  });

  it.each([
    [
      'rearranged',
      (tx: Tx, boardId: string, nodeId: string) =>
        updateBoardNodes(tx, boardId, [{ id: nodeId, x: 999 }]),
    ],
    [
      'reduced',
      (tx: Tx, boardId: string, nodeId: string) => removeNodesFromBoard(tx, boardId, [nodeId]),
    ],
    [
      'extended',
      (tx: Tx, boardId: string) =>
        addConceptToBoard(tx, boardId, createConcept(tx, { title: 'C' }).id, { x: 0, y: 99 }),
    ],
  ])('keeps a board that was %s since, with everything on it', (_, change) => {
    const board = boardWithTwo();
    step('Change', (tx) => change(tx, board.id, nodesOf(board.id)[0]!.id), BOARD);
    const before = nodesOf(board.id);
    expect(undoHandle()()).toEqual({ label: 'Create board', done: false });
    expect(state().boards.has(board.id)).toBe(true);
    expect(nodesOf(board.id)).toEqual(before);

    undo(BOARD);
    expect(undo()).toEqual({ label: 'Create board', done: true });
    expect([state().boards.size, state().boardNodes.size]).toEqual([0, 0]);
  });
});

describe('undo over several histories', () => {
  const ONE = boardScope('one');
  const TWO = boardScope('two');
  const BOTH = [ONE, APP_SCOPE];
  // Everything happens within the same millisecond, so the clock cannot tell what came first.
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
  afterEach(() => void vi.useRealTimers());

  /** One concept per step, named like its label, so that the state shows what is undone. */
  const add = (label: string, scope?: string) =>
    transact({ label, scope }, (tx) => createConcept(tx, { title: label }));
  const labels = (results: (UndoResult | null)[]) => results.map((result) => result?.label);
  const titles = () => [...state().concepts.values()].map(({ title }) => title).toSorted();

  it('takes the newest step, and redoes the one that was undone last', () => {
    add('1 board', ONE);
    add('2 app');
    add('3 other board', TWO);
    add('4 board', ONE);
    add('5 app');
    expect(labels([undo(BOTH), undo(BOTH), undo(BOTH)])).toEqual(['5 app', '4 board', '2 app']);
    expect(titles()).toEqual(['1 board', '3 other board']);
    expect(labels([redo(BOTH), redo(BOTH)])).toEqual(['2 app', '4 board']);
    expect(labels([undo(BOTH), undo(BOTH), undo(BOTH), undo(BOTH)])).toEqual([
      '4 board',
      '2 app',
      '1 board',
      undefined,
    ]);
    expect(labels([undo(TWO)])).toEqual(['3 other board']);
  });

  it.each([
    ['board', 'app', ONE, APP_SCOPE],
    ['app', 'board', APP_SCOPE, ONE],
  ])('redoes nothing of the %s after something new in the %s', (_, __, undone, changed) => {
    add('Undone', undone);
    undo(BOTH);
    add('New', changed);
    expect(redo(BOTH)).toBeNull();
    expect(titles()).toEqual(['New']);
    // What is new can still be undone and redone.
    expect(labels([undo(BOTH), redo(BOTH), redo(BOTH)])).toEqual(['New', 'New', undefined]);
  });

  it('ends redo of the general history on every page, but not on other boards', () => {
    add('General');
    add('Other board', TWO);
    undo(BOTH);
    undo(TWO);
    add('New', ONE);
    expect(redo()).toBeNull();
    expect(titles()).toEqual(['New']);
    expect(labels([redo(TWO)])).toEqual(['Other board']);
  });

  it('never removes the board that is open', () => {
    add('Before');
    const board = transact({ label: 'Create board' }, (tx) => createBoard(tx, { name: 'Board' }));
    const scopes = [boardScope(board.id), APP_SCOPE];
    transact({ label: 'Rename board', scope: scopes[0] }, (tx) =>
      updateBoard(tx, board.id, { name: 'Renamed' }),
    );
    expect(labels([undo(scopes, board.id), undo(scopes, board.id)])).toEqual([
      'Rename board',
      undefined,
    ]);
    expect(titles()).toEqual(['Before']);

    transact({ label: 'Delete board' }, (tx) => deleteBoard(tx, board.id));
    undo();
    expect(redo(scopes, board.id)).toBeNull();
    expect(labels([redo()])).toEqual(['Delete board']);
  });
});
