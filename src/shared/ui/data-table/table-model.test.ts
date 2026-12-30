import { describe, expect, it } from 'vitest';
import type { TableLayout } from '@/domain';
import {
  arrangeCards,
  arrangeRows,
  linesOfItems,
  moveColumn,
  pageEnd,
  sortRows,
  toggleSort,
  type DataTableColumn,
  type TableGrouping,
} from './table-model';

const LAYOUT: TableLayout = {
  display: 'table',
  sorting: [],
  hiddenColumns: [],
  columnOrder: [],
  columnWidths: {},
  groupBy: null,
};

interface Row {
  id: string;
  name: string;
  rank: number;
  topics: string[];
}

const rows: Row[] = [
  { id: '1', name: 'b', rank: 2, topics: ['redis', 'kafka'] },
  { id: '2', name: 'a', rank: 2, topics: ['redis'] },
  { id: '3', name: 'c', rank: 1, topics: [] },
];
const column = (id: string, compare?: DataTableColumn<Row>['compare']): DataTableColumn<Row> => ({
  id,
  header: id,
  width: 100,
  render: () => null,
  ...(compare ? { compare } : {}),
});
const columns = [
  column('name', (a, b) => a.name.localeCompare(b.name)),
  column('rank', (a, b) => a.rank - b.rank),
  column('note'),
];
const byTopic: TableGrouping<Row> = {
  id: 'topic',
  label: 'Topic',
  getGroups: (row) =>
    row.topics.length > 0
      ? row.topics.map((topic) => ({ key: topic, label: topic, order: 0 }))
      : [{ key: 'none', label: 'No topic', order: 1 }],
  groups: ['sql', 'redis', 'kafka'].map((topic) => ({ key: topic, label: topic, order: 0 })),
  isLink: true,
  move: () => {},
};
const ids = (list: Row[]) => list.map((row) => row.id).join('');

describe('rows with several lines', () => {
  it('are as high as the longest text needs, up to five lines', () => {
    const texts = ['one', 'one\ntwo', 'a\nb\nc\nd\ne\nf\ng'];
    const { items } = arrangeRows(
      texts.map((name, rank) => ({ id: name, name, rank, topics: [] })),
      columns,
      { ...LAYOUT, groupBy: 'topic' },
      [byTopic],
    );
    const shown = [column('rank'), { ...column('name'), text: ({ name }: Row) => name }];
    expect(linesOfItems(items, shown)).toEqual([1, 1, 2, 5]);
    expect(linesOfItems(items, [column('rank')])).toEqual([1, 1, 1, 1]);
  });

  it('do not make a page longer than what is seen', () => {
    const heights = [30, 30, 30, 110, 110, 30];
    expect(pageEnd(heights, 0, 1, 180)).toBe(3);
    expect(pageEnd(heights, 5, -1, 180)).toBe(4);
    expect(pageEnd(heights, 2, 1, 50)).toBe(3);
    expect(pageEnd(heights, 5, 1, 180)).toBe(6);
  });
});

describe('sortRows', () => {
  it('uses later columns to break ties', () => {
    expect(
      ids(
        sortRows(rows, columns, [
          { id: 'rank', desc: true },
          { id: 'name', desc: false },
        ]),
      ),
    ).toBe('213');
  });

  it('ignores columns that no longer exist', () => {
    expect(ids(sortRows(rows, columns, [{ id: 'removed', desc: true }]))).toBe('123');
  });
});

describe('toggleSort', () => {
  it('cycles ascending, descending, off', () => {
    const once = toggleSort([], { id: 'name' }, false);
    const twice = toggleSort(once, { id: 'name' }, false);
    expect(once).toEqual([{ id: 'name', desc: false }]);
    expect(twice).toEqual([{ id: 'name', desc: true }]);
    expect(toggleSort(twice, { id: 'name' }, false)).toEqual([]);
  });

  it('keeps the position of other columns when additive', () => {
    const sorting = [
      { id: 'rank', desc: false },
      { id: 'name', desc: false },
    ];
    expect(toggleSort(sorting, { id: 'rank' }, true)).toEqual([
      { id: 'rank', desc: true },
      { id: 'name', desc: false },
    ]);
  });
});

describe('arrangeRows', () => {
  it('lists a row in each of its groups but only once in the panel order', () => {
    const { items, orderedIds } = arrangeRows(
      rows,
      columns,
      { ...LAYOUT, sorting: [{ id: 'name', desc: false }], groupBy: 'topic' },
      [byTopic],
    );
    expect(items.map((item) => item.key)).toEqual([
      'group:kafka',
      'kafka:1',
      'group:redis',
      'redis:2',
      'redis:1',
      'group:none',
      'none:3',
    ]);
    expect(orderedIds).toEqual(['1', '2', '3']);
  });

  it('hides the rows of collapsed groups and keeps their count', () => {
    const { items } = arrangeRows(
      rows,
      columns,
      { ...LAYOUT, groupBy: 'topic' },
      [byTopic],
      new Set(['redis']),
    );
    const redis = items.find((item) => item.key === 'group:redis');
    expect(redis).toMatchObject({ count: 2, collapsed: true });
    expect(items.some((item) => item.key.startsWith('redis:'))).toBe(false);
  });
});

describe('arrangeCards', () => {
  const layout = { ...LAYOUT, sorting: [{ id: 'name', desc: false }] };
  const shown = (grouping: TableGrouping<Row>) =>
    arrangeCards(rows, columns, layout, grouping).columns.map(
      ({ group, cards }) => `${group.key}: ${cards.map(({ key }) => key).join(' ')}`,
    );

  it('puts a card into each of its columns, and columns of links without a card last', () => {
    expect(shown(byTopic)).toEqual([
      'kafka: kafka:1',
      'redis: redis:2 redis:1',
      'none: none:3',
      'sql: ',
    ]);
    expect(arrangeCards(rows, columns, layout, byTopic).orderedIds).toEqual(['1', '2', '3']);
  });

  it('leaves fixed values where they are, with or without a card', () => {
    const groups = [3, 2, 1].map((rank, order) => ({ key: `${rank}`, label: `${rank}`, order }));
    const byRank: TableGrouping<Row> = {
      id: 'rank',
      label: 'Rank',
      getGroups: ({ rank }) => groups.filter(({ key }) => key === `${rank}`),
      groups,
      move: () => {},
    };
    expect(shown(byRank)).toEqual(['3: ', '2: 2:2 2:1', '1: 1:3']);
  });
});

describe('column order', () => {
  it('moves past the visible neighbor, skipping hidden columns', () => {
    const layout = { ...LAYOUT, hiddenColumns: ['rank'] };
    expect(moveColumn(columns, layout, 'name', 1)).toEqual(['rank', 'note', 'name']);
  });
});
