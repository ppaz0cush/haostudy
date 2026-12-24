import { beforeEach, describe, expect, it } from 'vitest';
import {
  addConceptToBoard,
  createBoard,
  createConcept,
  createRelationship,
  deleteConcepts,
  deleteRelationships,
  ensureFallbackRelationshipType,
  setDates,
  updateBoardNodes,
  updateConcepts,
} from '@/domain';
import { replaceEntities, useEntities } from './entity-store';
import { emptySnapshot } from './snapshot';
import { addConcept, addQuestion } from './testing';
import { boardScope, clearHistory, redo, transact, undo, undoHandle } from './transactions';

const state = () => useEntities.getState();
const concept = (id: string) => state().concepts.get(id);
const rename = (id: string, title: string, scope?: string) =>
  transact({ label: 'Rename', scope }, (tx) => updateConcepts(tx, [id], { title }));

beforeEach(() => {
  replaceEntities(emptySnapshot().collections);
  transact({ label: 'setup' }, ensureFallbackRelationshipType);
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
    expect(undo()).toBe('Delete concept');
    expect(concept(redis.id)?.title).toBe('Redis');
    expect(state().boardNodes.size).toBe(1);
    expect(state().relationships.size).toBe(1);
    expect(state().questions.get(question.id)?.conceptIds).toEqual([redis.id]);
    expect(redo()).toBe('Delete concept');
    expect(concept(redis.id)).toBeUndefined();
    expect(state().relationships.size).toBe(0);
  });

  it('keeps separate histories per board', () => {
    const redis = addConcept('Redis');
    rename(redis.id, 'Redis on board', boardScope('one'));
    addConcept('Kafka');
    expect(undo(boardScope('two'))).toBeNull();
    expect(undo(boardScope('one'))).toBe('Rename');
    expect(concept(redis.id)?.title).toBe('Redis');
    expect(state().concepts.size).toBe(2);
  });

  it('does not overwrite a later edit of the same field', () => {
    const redis = addConcept('Redis');
    rename(redis.id, 'Renamed on board', boardScope('one'));
    rename(redis.id, 'Renamed in panel');
    undo(boardScope('one'));
    expect(concept(redis.id)?.title).toBe('Renamed in panel');
  });

  it('keeps list items that were added after the undone change', () => {
    const redis = addConcept('Redis', { topicIds: ['a', 'b'] });
    transact({ label: 'Remove topic' }, (tx) =>
      updateConcepts(tx, [redis.id], { topicIds: ['b'] }),
    );
    const undoRemoval = undoHandle();
    transact({ label: 'Add topic' }, (tx) =>
      updateConcepts(tx, [redis.id], { topicIds: ['b', 'c'] }),
    );
    undoRemoval();
    expect(concept(redis.id)?.topicIds).toEqual(['b', 'c', 'a']);
  });

  it('keeps a new concept that has been edited or used since', () => {
    const add = () => {
      const created = addConcept('New');
      return { id: created.id, undoAdd: undoHandle() };
    };
    const untouched = add();
    const edited = add();
    const connected = add();
    rename(edited.id, 'Edited');
    transact({ label: 'Connect' }, (tx) =>
      createRelationship(tx, { sourceId: connected.id, targetId: edited.id }),
    );
    for (const { undoAdd } of [untouched, edited, connected]) undoAdd();
    expect(concept(untouched.id)).toBeUndefined();
    expect(concept(edited.id)).toBeDefined();
    expect(concept(connected.id)).toBeDefined();
  });

  it('does not bring back a connection whose concept is gone', () => {
    const [a, b] = [addConcept('A'), addConcept('B')];
    const relationship = transact({ label: 'Connect' }, (tx) =>
      createRelationship(tx, { sourceId: a.id, targetId: b.id }),
    )!;
    transact({ label: 'Disconnect' }, (tx) => deleteRelationships(tx, [relationship.id]));
    const undoDisconnect = undoHandle();
    transact({ label: 'Delete' }, (tx) => deleteConcepts(tx, [a.id]));
    undoDisconnect();
    expect(state().relationships.size).toBe(0);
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
  });
});
