import { ChevronDown, ChevronRight } from 'lucide-react';
import { memo, type MouseEvent } from 'react';
import { cn } from '../../lib/cn';
import { Checkbox } from '../controls';
import { Dot } from '../Tag';
import { cellStyle, PINNED, PINNED_COLUMN } from './cell-style';
import type { DataTableColumn, TableItem } from './table-model';

interface RowProps<T> {
  id: string;
  itemKey: string;
  row: T;
  columns: readonly DataTableColumn<T>[];
  offset: number;
  height: number;
  active: boolean;
  open: boolean;
  selected: boolean;
  actions: RowActions<T>;
}

/** What can be done with any row. It has to stay the same object: a row is only drawn again when one of its properties changes. */
export interface RowActions<T> {
  select: (row: T, event: Event) => void;
  click: (row: T, key: string, event: MouseEvent) => void;
  openMenu: (row: T, key: string, event: MouseEvent) => void;
}

const INTERACTIVE = 'a, button, input, textarea, [role=checkbox]';

function Row<T>({
  id,
  itemKey,
  row,
  columns,
  offset,
  height,
  active,
  open,
  selected,
  actions,
}: RowProps<T>) {
  return (
    <div
      id={id}
      role="row"
      aria-selected={selected}
      style={{ transform: `translateY(${offset}px)`, height }}
      onClick={(event) => actions.click(row, itemKey, event)}
      // Shift extends the selection of rows, not that of the text.
      onMouseDown={(event) => event.shiftKey && event.preventDefault()}
      onContextMenu={(event) => actions.openMenu(row, itemKey, event)}
      className={cn(
        // A name that is being edited can become higher than its row. It covers the next ones, which stay where they are.
        'group/row absolute top-0 left-0 flex w-full border-b border-line pr-(--row-end) has-[textarea]:z-1',
        open || selected
          ? 'bg-accent-soft [--row-tint:var(--accent-soft)]'
          : active
            ? 'bg-hover [--row-tint:var(--hover)]'
            : 'hover:bg-hover hover:[--row-tint:var(--hover)]',
      )}
    >
      <div
        role="gridcell"
        className={cn(
          PINNED,
          'left-0 flex w-9 shrink-0 items-center justify-center',
          active && 'shadow-[inset_2px_0_0_var(--accent)]',
        )}
      >
        <Checkbox
          label="Select row"
          checked={selected}
          onCheckedChange={(_, event) => actions.select(row, event)}
          className={cn(
            !selected && 'opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100',
          )}
        />
      </div>
      {columns.map((column) => {
        const edit = (column.canEdit?.(row) ?? true) ? column.edit : undefined;
        return (
          <div
            key={column.id}
            role="gridcell"
            data-column={column.id}
            style={cellStyle(column)}
            onClick={
              edit &&
              ((event) => {
                if ((event.target as Element).closest(INTERACTIVE)) return;
                event.stopPropagation();
                edit(row, event.currentTarget);
              })
            }
            className={cn(
              'flex min-w-0 items-center gap-1 overflow-hidden px-2 whitespace-nowrap',
              'has-[textarea]:items-start has-[textarea]:overflow-visible has-[textarea]:pt-(--cell-top)',
              column.align === 'end' && 'justify-end tabular-nums',
              edit && 'hover:bg-active',
              column.hideable === false && [PINNED, PINNED_COLUMN],
            )}
          >
            {column.render(row, itemKey)}
          </div>
        );
      })}
    </div>
  );
}

/** Scrolling renders the table for every frame; unchanged rows must not take part in that. */
export const DataTableRow = memo(Row) as typeof Row;

export function DataTableGroupRow<T>({
  item,
  offset,
  height,
  onToggle,
}: {
  item: Extract<TableItem<T>, { kind: 'group' }>;
  offset: number;
  height: number;
  onToggle: () => void;
}) {
  const Chevron = item.collapsed ? ChevronRight : ChevronDown;
  return (
    <button
      type="button"
      aria-expanded={!item.collapsed}
      style={{ transform: `translateY(${offset}px)`, height }}
      onClick={onToggle}
      className="absolute top-0 left-0 flex w-full items-center gap-2 border-b border-line bg-panel px-2.5 text-left font-medium hover:bg-hover"
    >
      <Chevron size={14} aria-hidden className="text-fg-faint" />
      {item.group.tone && <Dot tone={item.group.tone} />}
      {item.group.label}
      <span className="text-xs font-normal text-fg-faint">{item.count}</span>
    </button>
  );
}
