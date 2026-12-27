import { beforeEach, describe, expect, it } from 'vitest';
import { replaceEntities, useEntities } from '@/data/entity-store';
import { emptySnapshot } from '@/data/snapshot';
import { transact } from '@/data/transactions';
import {
  createConcept,
  createSubpage,
  moveSubpage,
  possibleParents,
  putOnSubpages,
  reorder,
  subpagesIn,
  type Id,
  type Tx,
} from '..';

const run = <T>(operation: (tx: Tx) => T): T => transact({ label: 'test' }, operation);
const all = () => [...useEntities.getState().subpages.values()];
const namesIn = (parentId: Id | null) =>
  subpagesIn(all(), { scope: 'concepts', parentId }).map(({ name }) => name);
const add = (name: string, parentId: Id | null = null) =>
  run((tx) => createSubpage(tx, { name, scope: 'concepts', parentId }))!;

beforeEach(() => replaceEntities(emptySnapshot().collections));

describe('pages', () => {
  it('are in each other on two levels, and never deeper', () => {
    const [java, redis] = [add(' Java '), add('Redis')];
    const concurrency = add('Concurrency', java.id);
    expect(
      run((tx) =>
        createSubpage(tx, { name: 'Locks', scope: 'concepts', parentId: concurrency.id }),
      ),
    ).toBeNull();
    expect(
      run((tx) => createSubpage(tx, { name: 'Locks', scope: 'concepts', parentId: 'sub_gone' })),
    ).toBeNull();
    // It would take Concurrency one level deeper.
    expect(run((tx) => moveSubpage(tx, java.id, redis.id))).toBe(false);
    expect(run((tx) => moveSubpage(tx, redis.id, redis.id))).toBe(false);
    expect(possibleParents(all(), java)).toEqual([]);
    expect(possibleParents(all(), concurrency).map(({ name }) => name)).toEqual(['Java', 'Redis']);
    expect([namesIn(null), namesIn(java.id)]).toEqual([['Java', 'Redis'], ['Concurrency']]);
  });

  it('go behind the others when they are moved, and keep their place when nothing changes', () => {
    const [java, redis] = [add('Java'), add('Redis')];
    const [locks, heap] = [add('Locks', java.id), add('Heap', java.id)];
    run((tx) => reorder(tx, 'subpages', [heap.id, locks.id]));
    run((tx) => moveSubpage(tx, heap.id, java.id));
    expect(namesIn(java.id)).toEqual(['Heap', 'Locks']);
    run((tx) => moveSubpage(tx, redis.id, java.id));
    expect(namesIn(java.id)).toEqual(['Heap', 'Locks', 'Redis']);
    run((tx) => moveSubpage(tx, heap.id, null));
    expect(namesIn(null)).toEqual(['Java', 'Heap']);
  });
});

it('putting concepts on a page leaves their other pages alone, and does nothing twice', () => {
  const [java, redis] = [add('Java'), add('Redis')];
  const pool = run((tx) => createConcept(tx, { title: 'Pool', subpageIds: [redis.id] }));
  const pages = () => useEntities.getState().concepts.get(pool.id)!;
  run((tx) => putOnSubpages(tx, 'concepts', [pool.id], { add: [java.id, redis.id] }));
  expect(pages().subpageIds).toEqual([redis.id, java.id]);
  const before = pages();
  run((tx) => putOnSubpages(tx, 'concepts', [pool.id], { add: [java.id] }));
  expect(pages()).toBe(before);
  run((tx) => putOnSubpages(tx, 'concepts', [pool.id, 'cpt_gone'], { remove: [redis.id] }));
  expect(pages().subpageIds).toEqual([java.id]);
});
