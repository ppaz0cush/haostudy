import { beforeEach, expect, it } from 'vitest';
import { EMPTY_CONCEPT_FILTER, type ConceptView } from '@/domain';
import { createTableViewStore } from './use-table-view';

beforeEach(() => localStorage.clear());

it('continues with what an earlier version was showing', () => {
  const layout = {
    sorting: [{ id: 'status', desc: true }],
    hiddenColumns: ['created'],
    columnOrder: [],
    columnWidths: { title: 300 },
    groupBy: null,
  };
  const filter = { ...EMPTY_CONCEPT_FILTER, text: 'redis', statuses: ['needs-review'] };
  localStorage.setItem(
    'haostudy:table-concepts',
    JSON.stringify({ state: { viewId: 'viw_1', filter, layout }, version: 1 }),
  );
  const { store } = createTableViewStore<ConceptView>('concepts', EMPTY_CONCEPT_FILTER);
  expect(store.getState()).toEqual({
    viewId: 'viw_1',
    filter: { ...filter, statuses: ['editing'] },
    layout,
  });
});
