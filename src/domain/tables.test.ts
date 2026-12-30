import { describe, expect, it } from 'vitest';
import { boardGrouping, firstLayout, orderColumns, shownColumns, withColumns } from '.';

describe('the columns of a view', () => {
  const layout = firstLayout('concepts', null);

  it('keep their default place when a saved order does not know them', () => {
    const columns = ['name', 'rank', 'note'].map((id) => ({ id }));
    const order = orderColumns(columns, { columnOrder: ['note', 'name'] }).map(({ id }) => id);
    expect(order).toEqual(['note', 'rank', 'name']);
  });

  it('are the ones that were chosen, in their order, and the title is always there', () => {
    const chosen = withColumns('concepts', layout, ['created', 'title', 'topics']);
    expect(shownColumns('concepts', chosen)).toEqual(['created', 'title', 'topics']);
    expect(shownColumns('concepts', withColumns('concepts', layout, ['boards']))).toEqual([
      'title',
      'boards',
    ]);
    expect(shownColumns('concepts', { ...layout, hiddenColumns: ['title', 'status'] })).toContain(
      'title',
    );
  });
});

it('a board has columns even when the table has no groups, or one that is not known any more', () => {
  const layout = firstLayout('concepts', null);
  expect(boardGrouping('concepts', layout)).toBe('status');
  expect(boardGrouping('boards', layout)).toBe('priority');
  expect(boardGrouping('concepts', { ...layout, groupBy: 'topic' })).toBe('topic');
  expect(boardGrouping('boards', { ...layout, groupBy: 'status' })).toBe('priority');
});
