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
const createView = () => createTableViewStore<ConceptView>('concepts');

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
    layout: { display: 'table', ...layout },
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
  const { store } = createTableViewStore<BoardView>('boards');
  expect(store.getState()).toEqual({
    viewId: null,
    filter: EMPTY_BOARD_FILTER,
    layout: { display: 'table', ...layout },
  });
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

it('does not take a view for changed that an update has given a new property', () => {
  const source = createView();
  const { display, ...before } = source.initial.layout;
  const view = (id: string, layout: object) =>
    ({
      id,
      scope: 'concepts',
      name: id,
      filter: EMPTY_CONCEPT_FILTER,
      layout,
      subpageIds: [],
      order: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }) as unknown as ConceptView;
  replaceEntities({
    ...emptySnapshot().collections,
    // As the database adds it, and as a tab has it that was open during the update.
    savedViews: [view('viw_last', { ...before, display }), view('viw_missing', before)],
  });
  const { result } = renderHook(() => useTableView(source));
  for (const id of ['viw_last', 'viw_missing']) {
    act(() => result.current.selectView(id));
    expect(result.current).toMatchObject({ activeViewId: id, isModified: false });
    expect(result.current.layout.display).toBe('table');
  }
  act(() => result.current.setLayout({ display: 'board' }));
  expect(result.current.isModified).toBe(true);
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
