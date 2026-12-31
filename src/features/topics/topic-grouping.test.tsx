import { renderHook } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { transact, undo, useEntities } from '@/data';
import { replaceEntities } from '@/data/entity-store';
import { emptySnapshot } from '@/data/snapshot';
import { createConcept, createTopic, type Concept } from '@/domain';
import { NO_GROUP } from '@/shared/ui/data-table';
import { useTopicGrouping } from './topic-grouping';

const concept = (id: string) => useEntities.getState().concepts.get(id)!;

beforeEach(() => replaceEntities(emptySnapshot().collections));

it('moves between topics, and leaves the others of a concept alone', () => {
  const [a, b, c] = transact({ label: 'Topics' }, (tx) =>
    ['A', 'B', 'C'].map((name) => createTopic(tx, { name }).id),
  ) as [string, string, string];
  const { id } = transact({ label: 'Add' }, (tx) =>
    createConcept(tx, { title: 'Redis', topicIds: [a, b] }),
  );
  const { result } = renderHook(() => useTopicGrouping<Concept>('concepts'));
  const move = (from: string, to: string) =>
    transact({ label: 'Move' }, (tx) => result.current.move(tx, [id], from, to));

  move(a, c);
  expect(concept(id).topicIds).toEqual([b, c]);
  move(c, b);
  expect(concept(id).topicIds).toEqual([b]);
  move(b, NO_GROUP);
  expect(concept(id).topicIds).toEqual([]);
  expect(result.current.getGroups(concept(id))).toMatchObject([{ key: NO_GROUP }]);
  move(NO_GROUP, a);
  expect(concept(id).topicIds).toEqual([a]);
  undo();
  expect(concept(id).topicIds).toEqual([]);
});
