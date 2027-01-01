import { expect, it } from 'vitest';
import {
  createRelationship,
  ensureFallbackRelationshipType,
  FALLBACK_RELATIONSHIP_TYPE_ID,
} from '@/domain';
import { addConcept } from './testing';
import { transact } from './transactions';
import { usesOf } from './uses';

it('names the lines of a concept with their other end, and says so for one without any', async () => {
  const [redis, cache, alone] = ['Redis', 'Cache', 'Alone'].map((title) => addConcept(title).id);
  const line = transact({ label: 'Connect' }, (tx) => {
    ensureFallbackRelationshipType(tx);
    return createRelationship(tx, {
      sourceId: redis!,
      targetId: cache!,
      typeId: FALLBACK_RELATIONSHIP_TYPE_ID,
    })!;
  });
  expect(await usesOf([cache!, alone!])).toEqual(
    new Map([
      [cache, [{ kind: 'line', conceptId: redis, lineId: line.id }]],
      [alone, []],
    ]),
  );
});
