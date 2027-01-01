import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { replaceEntities, useEntities } from '@/data/entity-store';
import { emptySnapshot } from '@/data/snapshot';
import { transact } from '@/data/transactions';
import {
  changeRelationshipType,
  correctPracticedAt,
  correctResult,
  createConcept,
  createRelationship,
  createRelationshipType,
  deleteRelationshipType,
  ensureFallbackRelationshipType,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  recordResult,
  reverseRelationship,
  setDates,
  takeBackResult,
  updateConcepts,
  updateRelationship,
  updateRelationshipType,
  type Rating,
  type RelationshipDraft,
  type Tx,
} from '..';

const NOW = '2026-06-10T10:05:30.000Z';
const run = <T>(operation: (tx: Tx) => T): T => transact({ label: 'test' }, operation);
const state = () => useEntities.getState();

let redis = '';
let kafka = '';
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(NOW) });
  replaceEntities(emptySnapshot().collections);
  run(ensureFallbackRelationshipType);
  [redis, kafka] = ['Redis', 'Kafka'].map((title) =>
    run((tx) => createConcept(tx, { title }).id),
  ) as [string, string];
});
afterEach(() => void vi.useRealTimers());

describe('a line', () => {
  const lines = () => [...state().relationships.values()];
  const draw = (draft: Partial<RelationshipDraft> = {}) =>
    run((tx) => createRelationship(tx, { sourceId: redis, targetId: kafka, ...draft }))!;
  const newKind = () => run((tx) => createRelationshipType(tx, { name: 'uses' })).id;

  it('leads from one concept to another one, and is there once', () => {
    const line = draw();
    expect(draw({ targetId: redis })).toBeNull();
    // "Related to" has no direction, so the other way round it is the same.
    expect(draw({ sourceId: kafka, targetId: redis }).id).toBe(line.id);
    const typeId = newKind();
    expect(draw({ typeId }).id).not.toBe(draw({ typeId, sourceId: kafka, targetId: redis }).id);
  });

  it('becomes one with the line that says the same after a change, and whoever changes it goes on with that', () => {
    const typeId = newKind();
    const related = draw();
    const [there, back] = [draw({ typeId }), draw({ typeId, sourceId: kafka, targetId: redis })];
    expect(run((tx) => reverseRelationship(tx, back.id))).toBe(there.id);
    const again = draw({ typeId, sourceId: kafka, targetId: redis });
    expect(run((tx) => updateRelationship(tx, again.id, { directed: false }))).toBe(there.id);
    expect(run((tx) => changeRelationshipType(tx, there.id, FALLBACK_RELATIONSHIP_TYPE_ID))).toBe(
      related.id,
    );
    expect(lines().map(({ id }) => id)).toEqual([related.id]);
    // And it is not in its own way.
    expect(run((tx) => updateRelationship(tx, related.id, { ...related }))).toBe(related.id);
  });

  it('is compared only after everything has changed that changes together', () => {
    const typeId = newKind();
    const related = draw();
    draw({ typeId });
    // The new kind alone would make the two equal.
    const patch = { typeId, directed: true, sourceId: kafka, targetId: redis };
    expect(run((tx) => updateRelationship(tx, related.id, patch))).toBe(related.id);
    expect(state().relationships.get(related.id)).toMatchObject(patch);
  });

  it('keeps the words and the note of the other one when its kind is deleted and both are one', () => {
    const typeId = newKind();
    draw({ note: 'Cả hai đều nhanh' });
    draw({ typeId, label: 'đọc từ', note: 'qua Lua 🧠' });
    run((tx) => deleteRelationshipType(tx, typeId));
    expect(lines()).toEqual([
      expect.objectContaining({
        typeId: FALLBACK_RELATIONSHIP_TYPE_ID,
        label: 'đọc từ',
        note: 'Cả hai đều nhanh\nqua Lua 🧠',
      }),
    ]);
  });

  it('can always be "related to", whatever he calls that', () => {
    run((tx) => deleteRelationshipType(tx, FALLBACK_RELATIONSHIP_TYPE_ID));
    run((tx) => updateRelationshipType(tx, FALLBACK_RELATIONSHIP_TYPE_ID, { name: 'thuộc về' }));
    run(ensureFallbackRelationshipType);
    expect(state().relationshipTypes.get(FALLBACK_RELATIONSHIP_TYPE_ID)?.name).toBe('thuộc về');
  });
});

describe('dates set by hand', () => {
  const dates = () => {
    const { createdAt, updatedAt } = state().concepts.get(redis)!;
    return { createdAt, updatedAt };
  };

  it('last until the next edit', () => {
    const chosen = { createdAt: '2020-01-01T08:00:00.000Z', updatedAt: '2021-01-01T08:00:00.000Z' };
    const byHand = { label: 'Change dates', restoresDates: true };
    expect(transact(byHand, (tx) => setDates(tx, 'concepts', redis, chosen))).toBe(true);
    expect(dates()).toEqual(chosen);
    run((tx) => updateConcepts(tx, [redis], { title: 'Redis 8' }));
    expect(dates()).toEqual({ ...chosen, updatedAt: NOW });
  });

  it('are refused in the future, reversed, or when they are none, but not for the seconds that nobody can choose', () => {
    const set = (patch: object) => run((tx) => setDates(tx, 'concepts', redis, patch));
    expect(set({ updatedAt: '2026-06-10T10:06:00.000Z' })).toBe(false);
    expect(set({ updatedAt: '2026-06-10T10:04:00.000Z' })).toBe(false);
    expect(set({ createdAt: '' })).toBe(false);
    expect(set({ updatedAt: '2026-06-10T10:05:00.000Z' })).toBe(true);
    expect(dates()).toEqual({ createdAt: NOW, updatedAt: NOW });
  });
});

describe('a result of practice', () => {
  const concept = () => state().concepts.get(redis)!;
  const rate = (rating: Rating) => {
    vi.advanceTimersByTime(1000);
    return run((tx) => recordResult(tx, redis, rating))!;
  };

  it('is no edit, and the last one counts, also when the clock was set back', () => {
    rate('no');
    vi.setSystemTime(Date.now() - 60_000);
    const last = rate('good');
    expect(concept()).toMatchObject({ lastResult: 'good', practiceCount: 2, updatedAt: NOW });
    run((tx) => takeBackResult(tx, last));
    expect(concept()).toMatchObject({ lastResult: 'no', practiceCount: 1 });
  });

  it('can be corrected as long as it is the last one, and taken back at any time', () => {
    const [first, second] = [rate('no'), rate('partly')];
    expect(run((tx) => correctResult(tx, first, 'good'))).toBe(false);
    expect(run((tx) => correctResult(tx, second, 'good'))).toBe(true);
    // It cannot be before the one before it, because it is the last one.
    expect(run((tx) => correctPracticedAt(tx, second, '2026-06-09T10:00:00.000Z'))).toBe(false);
    run((tx) => takeBackResult(tx, first));
    expect(concept()).toMatchObject({ lastResult: 'good', practiceCount: 1 });
    expect(state().practiceResults.get(second)?.previousRating).toBeNull();
    run((tx) => takeBackResult(tx, second));
    expect(concept()).toMatchObject({ lastResult: null, practicedAt: null, practiceCount: 0 });
  });
});
