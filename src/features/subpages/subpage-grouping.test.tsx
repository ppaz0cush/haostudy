import { renderHook } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { transact, useEntities } from '@/data';
import { replaceEntities } from '@/data/entity-store';
import { emptySnapshot } from '@/data/snapshot';
import { createConcept, createSubpage, type Concept } from '@/domain';
import { NO_GROUP } from '@/shared/ui/data-table';
import { useSubpageGrouping } from './subpage-grouping';

const concept = (id: string) => useEntities.getState().concepts.get(id)!;

beforeEach(() => replaceEntities(emptySnapshot().collections));

it('moves between pages', () => {
  const [java, redis] = transact({ label: 'Pages' }, (tx) =>
    ['Java', 'Redis'].map(
      (name) => createSubpage(tx, { scope: 'concepts', parentId: null, name })!.id,
    ),
  ) as [string, string];
  const { id } = transact({ label: 'Add' }, (tx) =>
    createConcept(tx, { title: 'Cache', subpageIds: [java] }),
  );
  const { result } = renderHook(() => useSubpageGrouping<Concept>('concepts'));
  const move = (from: string, to: string) =>
    transact({ label: 'Move' }, (tx) => result.current.move(tx, [id], from, to));
  move(java, redis);
  expect(concept(id).subpageIds).toEqual([redis]);
  move(redis, NO_GROUP);
  expect(concept(id).subpageIds).toEqual([]);
});
