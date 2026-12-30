import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { TableLayout } from '@/domain';
import { DataTable } from './DataTable';
import { arrangeRows, type DataTableColumn, type TableGrouping } from './table-model';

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
  title: string;
}

const rows: Row[] = ['Kafka', 'Redis', 'Java', 'Spring'].map((title) => ({ id: title, title }));
const columns: DataTableColumn<Row>[] = [
  {
    id: 'title',
    header: 'Title',
    width: 200,
    render: (row) => row.title,
    compare: (a, b) => a.title.localeCompare(b.title),
  },
];

const byLength: TableGrouping<Row> = {
  id: 'length',
  label: 'Length',
  getGroups: ({ title }) => [
    { key: `${title.length}`, label: `${title.length}`, order: title.length },
  ],
  groups: [],
  move: () => {},
};

type TableProps = Partial<Pick<ComponentProps<typeof DataTable<Row>>, 'onOpen' | 'onRowKey'>> & {
  /** Rows that a filter lets through. */
  shown?: readonly Row[];
  groupBy?: string;
  collapsed?: ReadonlySet<string>;
};

function Table({ onOpen, onRowKey, shown = rows, groupBy, collapsed }: TableProps) {
  const [layout, setLayout] = useState({ ...LAYOUT, groupBy: groupBy ?? null });
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  return (
    <>
      <output>{[...selection].toSorted().join(' ')}</output>
      <DataTable
        label="Topics"
        rows={arrangeRows(shown, columns, layout, [byLength], collapsed)}
        columns={columns}
        layout={layout}
        onLayoutChange={(patch) => setLayout({ ...layout, ...patch })}
        onOpen={(row) => onOpen?.(row)}
        onRowKey={onRowKey}
        selection={selection}
        onSelectionChange={setSelection}
        scrollKey="test"
        empty="Nothing here"
      />
    </>
  );
}

const titles = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.textContent);
const selected = () => screen.getByRole('status').textContent;
const active = () => {
  const id = screen.getByRole('grid').getAttribute('aria-activedescendant');
  return id ? document.getElementById(id)?.textContent : null;
};

describe('DataTable', () => {
  it('is operated with the keyboard', async () => {
    const onOpen = vi.fn();
    const onRowKey = vi.fn();
    render(<Table onOpen={onOpen} onRowKey={onRowKey} />);
    screen.getByRole('grid').focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(onOpen).toHaveBeenCalledWith(rows[1]);
    await userEvent.keyboard('x{Shift>}{ArrowDown}{/Shift}');
    expect(selected()).toBe('Java Redis');
    await userEvent.keyboard('p');
    const [event, row] = onRowKey.mock.lastCall!;
    expect([event.key, row]).toEqual(['p', rows[2]]);
    await userEvent.keyboard('{Escape}');
    expect(selected()).toBe('');
  });

  it('selects ranges in the visible order', async () => {
    const user = userEvent.setup();
    render(<Table />);
    await user.click(screen.getByRole('button', { name: /^Title/ }));
    expect(titles()).toEqual(['Java', 'Kafka', 'Redis', 'Spring']);
    const [java, , redis] = screen.getAllByRole('checkbox', { name: 'Select row' });
    await user.click(java!);
    await user.keyboard('{Shift>}');
    await user.click(redis!);
    await user.keyboard('{/Shift}');
    expect(selected()).toBe('Java Kafka Redis');
  });

  it('goes on where the active row was after a change has moved it out of the table', async () => {
    const [kafka, redis, java, spring] = rows as [Row, Row, Row, Row];
    const { rerender } = render(<Table />);
    screen.getByRole('grid').focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(active()).toBe('Redis');
    rerender(<Table shown={[kafka, java, spring]} />);
    // Nothing is active until a key is pressed, or the next edit would hit a row that nobody has chosen.
    expect(active()).toBeNull();
    await userEvent.keyboard('{ArrowDown}');
    expect(active()).toBe('Java');
    rerender(<Table shown={[kafka, redis, spring]} />);
    await userEvent.keyboard('{ArrowUp}');
    expect(active()).toBe('Redis');
    await userEvent.keyboard('{End}');
    rerender(<Table shown={[kafka, redis]} />);
    await userEvent.keyboard('{ArrowDown}');
    expect(active()).toBe('Redis');
  });

  it('keeps the active row, however far away it is', async () => {
    const many = Array.from({ length: 100 }, (_, index) => ({ id: `${index}`, title: `${index}` }));
    render(<Table shown={many} />);
    screen.getByRole('grid').focus();
    await userEvent.keyboard('{End}');
    // Nothing scrolls here, so this row is not among the visible ones.
    expect(titles()).not.toContain('50');
    expect(active()).toBe('99');
  });

  it('goes on behind a group that was collapsed around the active row', async () => {
    const { rerender } = render(<Table groupBy="length" />);
    screen.getByRole('grid').focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(active()).toBe('Redis');
    rerender(<Table groupBy="length" collapsed={new Set(['5'])} />);
    await userEvent.keyboard('{ArrowDown}');
    expect(active()).toBe('Spring');
  });

  it('reaches the first and the last row across the headings of groups', async () => {
    render(<Table groupBy="length" collapsed={new Set(['6'])} />);
    screen.getByRole('grid').focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Home}');
    expect(active()).toBe('Java');
    await userEvent.keyboard('{End}');
    expect(active()).toBe('Redis');
  });
});
