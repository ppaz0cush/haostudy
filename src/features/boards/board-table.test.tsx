import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { transact } from '@/data';
import { createSubpage, TABLES } from '@/domain';
import { useBoardColumns, useBoardGroupings } from './board-table';

it('has the columns and groupings that the server knows, so that an AI can make every view', () => {
  transact({ label: 'Add page' }, (tx) =>
    createSubpage(tx, { name: 'Kafka', scope: 'boards', parentId: null }),
  );
  const columns = renderHook(() => useBoardColumns({ renamingKey: null, onRenamed: () => {} }));
  const groupings = renderHook(() => useBoardGroupings());
  expect(TABLES.boards).toMatchObject({
    columns: columns.result.current.map(({ id }) => id),
    unsorted: columns.result.current.flatMap(({ id, compare }) => (compare ? [] : [id])),
    groupings: groupings.result.current.map(({ id }) => id),
  });
});
