import { beforeEach, describe, expect, it } from 'vitest';
import { redo, transact, undo, useEntities } from '@/data';
import { createConcept } from '@/domain';
import { NEW_EXPLORATION, redoIn, undoIn, withStep } from './exploration-history';

const addConcept = (title: string) =>
  transact({ label: `Add ${title}` }, (tx) => createConcept(tx, { title }));
const titles = () => [...useEntities.getState().concepts.values()].map(({ title }) => title);

beforeEach(() => {
  while (undo());
});

describe('undo in an exploration', () => {
  it('takes back what was done there, and nothing that is not on the screen', () => {
    addConcept('Redis');
    const hidden = withStep(NEW_EXPLORATION, 'Hide concept', { hiddenIds: ['a'] });

    const undone = undoIn(hidden);
    expect(undone.result).toEqual({ label: 'Hide concept', done: true });
    expect(undone.state.hiddenIds).toEqual([]);
    expect(titles()).toEqual(['Redis']);

    const redone = redoIn(undone.state);
    expect(redone.result).toEqual({ label: 'Hide concept', done: true });
    expect(redone.state.hiddenIds).toEqual(['a']);
  });

  it('goes back and forth in the order in which things were done, here and to the knowledge', () => {
    const expanded = withStep(NEW_EXPLORATION, 'Expand connections', { expandedIds: ['a'] });
    addConcept('Redis');
    const hidden = withStep(expanded, 'Hide concept', { hiddenIds: ['b'] });

    let { state, result } = undoIn(hidden);
    const labels = [result?.label];
    for (const go of [undoIn, undoIn, redoIn, redoIn, redoIn]) {
      ({ state, result } = go(state));
      labels.push(result?.label);
    }
    expect(labels).toEqual([
      'Hide concept',
      'Add Redis',
      'Expand connections',
      'Expand connections',
      'Add Redis',
      'Hide concept',
    ]);
    expect(state).toMatchObject({ expandedIds: ['a'], hiddenIds: ['b'] });
    expect(titles()).toEqual(['Redis']);
  });

  it('redoes nothing after something new, here or to the knowledge', () => {
    const { state } = undoIn(withStep(NEW_EXPLORATION, 'Hide concept', { hiddenIds: ['a'] }));
    addConcept('Redis');
    expect(redoIn(state)).toEqual({ state, result: null });

    undo();
    const moved = withStep(state, 'Move concept', { placement: new Map() });
    expect(redoIn(moved)).toEqual({ state: moved, result: null });
    expect(titles()).toEqual([]);
    // Elsewhere the exploration cannot be seen, so there it changes nothing.
    expect(redo()).toEqual({ label: 'Add Redis', done: true });
  });
});
