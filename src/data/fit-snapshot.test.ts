import { afterEach, expect, it, vi } from 'vitest';
import { FALLBACK_RELATIONSHIP_TYPE_ID } from '@/domain';
import { generateMockWorkspace } from '@/mock-data/generate';
import { fitSnapshot } from './fit-snapshot';

afterEach(() => vi.useRealTimers());

it('the same data becomes the same on another day, so that its import can go on', () => {
  const { collections, ...others } = generateMockWorkspace(Date.parse('2026-12-01T12:00:00.000Z'));
  const [, removed] = collections.concepts.splice(0, 2);
  collections.relationshipTypes = collections.relationshipTypes.filter(
    ({ id }) => id !== FALLBACK_RELATIONSHIP_TYPE_ID,
  );
  const fitOn = (day: string) => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(day) });
    return fitSnapshot({ ...others, collections });
  };
  const first = fitOn('2026-12-02T09:00:00.000Z');
  expect(first.snapshot.collections.relationshipTypes.map(({ id }) => id)).toContain(
    FALLBACK_RELATIONSHIP_TYPE_ID,
  );
  expect(first.snapshot.collections.concepts).not.toContainEqual(removed);
  expect(first.repairs).not.toEqual([]);
  expect(fitOn('2026-12-03T00:05:00.000Z')).toEqual(first);
});
