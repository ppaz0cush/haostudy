import { memo, useState } from 'react';
import { cn } from '../../lib/cn';
import { Checkbox } from '../controls';
import type { RowActions } from './DataTableRow';
import type { DataTableColumn } from './table-model';

interface CardProps<T> {
  id: string;
  itemKey: string;
  row: T;
  title: DataTableColumn<T>;
  /** What else is shown, without what has no value. */
  fields: readonly DataTableColumn<T>[];
  active: boolean;
  open: boolean;
  selected: boolean;
  dragged: boolean;
  compact: boolean;
  actions: RowActions<T>;
}

const INTERACTIVE = 'a, button, input, textarea, [role=checkbox]';

function PlainCard<T>({
  id,
  itemKey,
  row,
  title,
  fields,
  active,
  open,
  selected,
  dragged,
  compact,
  actions,
}: CardProps<T>) {
  const [isTyping, setIsTyping] = useState(false);
  const shown = fields.filter(({ isEmpty, text }) => !(isEmpty?.(row) ?? text?.(row) === ''));
  return (
    <div
      id={id}
      role="gridcell"
      aria-selected={selected}
      data-card={itemKey}
      // While a name is edited, the mouse selects text in it.
      draggable={!isTyping}
      onFocus={(event) => setIsTyping(event.target.matches('input, textarea'))}
      onBlur={() => setIsTyping(false)}
      onClick={(event) => actions.click(row, itemKey, event)}
      onMouseDown={(event) => event.shiftKey && event.preventDefault()}
      onContextMenu={(event) => actions.openMenu(row, itemKey, event)}
      className={cn(
        'group/card flex flex-col gap-1.5 rounded-md border border-line bg-raised px-2.5 hover:border-line-strong',
        compact ? 'py-1.5' : 'py-2.5',
        (open || selected) && 'bg-[linear-gradient(var(--accent-soft),var(--accent-soft))]',
        active && 'border-accent hover:border-accent',
        dragged && 'opacity-50',
      )}
    >
      <div className="flex min-w-0 items-start gap-1.5">
        <div
          data-column={title.id}
          className="flex min-w-0 flex-1 items-start gap-1.5 [&>svg]:mt-0.5"
        >
          {title.render(row, itemKey)}
        </div>
        <Checkbox
          label="Select card"
          checked={selected}
          onCheckedChange={(_, event) => actions.select(row, event)}
          className={cn(
            'mt-0.5',
            !selected && 'opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100',
          )}
        />
      </div>
      {shown.length > 0 && (
        <div className="-mx-1 flex flex-wrap items-center gap-x-1 gap-y-1">
          {shown.map((column) => (
            <div
              key={column.id}
              role="presentation"
              data-column={column.id}
              title={column.needsHeader ? undefined : column.header}
              onClick={
                column.edit
                  ? (event) => {
                      if ((event.target as Element).closest(INTERACTIVE)) return;
                      // These select the card, wherever it is clicked.
                      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                      event.stopPropagation();
                      column.edit!(row, event.currentTarget);
                    }
                  : undefined
              }
              className={cn(
                'flex max-w-full min-w-0 flex-wrap items-center gap-1 rounded-sm px-1 py-0.5',
                column.text && 'basis-full',
                column.edit && 'hover:bg-active',
              )}
            >
              {column.needsHeader && <span className="text-xs text-fg-faint">{column.header}</span>}
              {column.render(row, itemKey)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Scrolling and dragging render the board often; unchanged cards must not take part in that. */
export const Card = memo(PlainCard) as typeof PlainCard;
