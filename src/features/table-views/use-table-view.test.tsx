import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { currentSchemaVersion } from '@/data';
import {
  EMPTY_BOARD_FILTER,
  EMPTY_CONCEPT_FILTER,
  type BoardView,
  type ConceptView,
} from '@/domain';
import { createTableViewStore, useTableView } from './use-table-view';

beforeEach(() => localStorage.clear());

const remember = (state: object) =>
  localStorage.setItem(
    'haostudy:table-concepts',
    JSON.stringify({ state, version: currentSchemaVersion() }),
  );
const createView = () => createTableViewStore<ConceptView>('concepts', EMPTY_CONCEPT_FILTER);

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
  expect(createView().store.getState()).toEqual({
    viewId: 'viw_1',
    filter: { ...filter, statuses: ['editing'] },
    layout,
  });
});

it('keeps the columns of the boards from before their table had filters', () => {
  const layout = {
    sorting: [{ id: 'name', desc: false }],
    hiddenColumns: [],
    columnOrder: [],
    columnWidths: { name: 420 },
    groupBy: null,
  };
  localStorage.setItem('haostudy:table-boards', JSON.stringify({ state: { layout }, version: 1 }));
  const { store } = createTableViewStore<BoardView>('boards', EMPTY_BOARD_FILTER);
  expect(store.getState()).toEqual({ viewId: null, filter: EMPTY_BOARD_FILTER, layout });
});

it('drops only what it cannot use from the filters and columns of another version', () => {
  const { initial } = createView();
  remember({
    viewId: null,
    filter: { text: 'redis', document: 'outdated', color: 'red', statuses: ['editing', 'gone'] },
    layout: { groupBy: 'topic', columnWidths: { title: 'wide' } },
  });
  expect(createView().store.getState()).toEqual({
    viewId: null,
    filter: { ...EMPTY_CONCEPT_FILTER, text: 'redis' },
    layout: { ...initial.layout, groupBy: 'topic' },
  });
});

it('keeps the first of two changes that a filter makes while its popover is open', () => {
  const source = createView();
  const { result } = renderHook(() => useTableView(source));
  const { setFilter } = result.current;
  act(() => setFilter({ topicIds: ['top_1'] }));
  act(() => setFilter({ topicMatch: 'none' }));
  expect(result.current.filter).toMatchObject({ topicIds: ['top_1'], topicMatch: 'none' });
});

it('does not take what it reads again for a change of the view', () => {
  const { initial } = createView();
  remember(initial);
  const { result } = renderHook(() => useTableView(createView()));
  expect(result.current).toMatchObject({ isModified: false, isFiltered: false });
});
