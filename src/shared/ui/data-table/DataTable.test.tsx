import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DataTable } from './DataTable';
import { arrangeRows, DEFAULT_TABLE_LAYOUT, type DataTableColumn } from './table-model';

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

type TableProps = Partial<Pick<ComponentProps<typeof DataTable<Row>>, 'onOpen' | 'onRowKey'>>;

function Table({ onOpen, onRowKey }: TableProps) {
  const [layout, setLayout] = useState(DEFAULT_TABLE_LAYOUT);
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  return (
    <>
      <output>{[...selection].toSorted().join(' ')}</output>
      <DataTable
        label="Topics"
        rows={arrangeRows(rows, columns, layout, [], new Set())}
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
});
