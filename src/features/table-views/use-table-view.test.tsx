import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { currentSchemaVersion, undo, useEntities } from '@/data';
import { replaceEntities } from '@/data/entity-store';
import { emptySnapshot } from '@/data/snapshot';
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

describe('the first view', () => {
  beforeEach(() => replaceEntities(emptySnapshot().collections));

  const stored = () =>
    [...useEntities.getState().savedViews.values()].map(({ id, name, filter }) => [
      id,
      name,
      filter.text,
    ]);

  it('is saved when it is changed, and not because somebody looks at it', () => {
    const source = createView();
    const { result } = renderHook(() => useTableView(source));
    expect(result.current.views).toMatchObject([{ id: 'viw_all_concepts', name: 'All' }]);
    act(() => result.current.setFilter({ text: 'redis' }));
    expect(stored()).toEqual([]);
    act(() => result.current.updateView());
    expect(stored()).toEqual([['viw_all_concepts', 'All', 'redis']]);
    expect(result.current.isModified).toBe(false);
    act(() => void undo());
    expect(stored()).toEqual([]);
    expect(result.current).toMatchObject({ isModified: true, canDelete: false });
  });

  it('stays as it was when another one is saved, and only the last one cannot be deleted', () => {
    const source = createView();
    const { result } = renderHook(() => useTableView(source));
    act(() => result.current.setFilter({ text: 'redis' }));
    act(() => result.current.saveAs('Redis'));
    const redis = result.current.activeViewId;
    expect(stored()).toEqual([
      ['viw_all_concepts', 'All', ''],
      [redis, 'Redis', 'redis'],
    ]);
    act(() => result.current.deleteView(redis));
    expect(result.current).toMatchObject({
      activeViewId: 'viw_all_concepts',
      filter: { text: '' },
    });
    act(() => result.current.deleteView('viw_all_concepts'));
    expect(stored()).toEqual([['viw_all_concepts', 'All', '']]);
  });

  it('is the one that is shown when the chosen one was deleted elsewhere', () => {
    remember({ viewId: 'viw_gone' });
    const { result } = renderHook(() => useTableView(createView()));
    expect(result.current.activeViewId).toBe('viw_all_concepts');
  });
});
