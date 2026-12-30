import { ArrowDown, ArrowUp, Settings2 } from 'lucide-react';
import { Fragment } from 'react';
import { boardGrouping, orderColumns, type SubpageScope, type TableLayout } from '@/domain';
import { useLive, type Live } from '@/shared/lib/live';
import { setPreferences, usePreferences } from '@/shared/preferences';
import { Button, IconButton } from '@/shared/ui/Button';
import { Segmented, Switch } from '@/shared/ui/controls';
import type { DataTableColumn, TableGrouping } from '@/shared/ui/data-table';
import { openPopover } from '@/shared/ui/overlays';

const SELECT = 'h-7 min-w-0 rounded-md border border-line-strong bg-raised px-1.5';

interface ViewOptionsProps<T> {
  columns: readonly DataTableColumn<T>[];
  groupings: readonly TableGrouping<T>[];
  layout: Live<TableLayout>;
  scope: SubpageScope;
  onLayoutChange: (patch: Partial<TableLayout>) => void;
}

/** Grouping, row height and visible columns, and on a board also the order, for which a table has its headers. */
export function ViewOptions<T>(props: ViewOptionsProps<T>) {
  return (
    <Button
      size="sm"
      variant="ghost"
      icon={Settings2}
      onClick={(event) => openPopover(event.currentTarget, () => <Options {...props} />)}
    >
      View
    </Button>
  );
}

function Options<T>({
  columns,
  groupings,
  layout: liveLayout,
  scope,
  onLayoutChange,
}: ViewOptionsProps<T>) {
  const layout = useLive(liveLayout);
  const isBoard = layout.display === 'board';
  const groupBy = isBoard ? boardGrouping(scope, layout) : layout.groupBy;
  const density = usePreferences((state) => state.density);
  return (
    <div className="w-68 p-3">
      <div className="grid grid-cols-[5rem_1fr] items-center gap-y-2">
        <span className="text-fg-muted">{isBoard ? 'Cards' : 'Rows'}</span>
        <Segmented
          label={isBoard ? 'Card height' : 'Row height'}
          value={density}
          onValueChange={(value) => setPreferences({ density: value })}
          options={[
            { value: 'compact', label: 'Compact' },
            { value: 'comfortable', label: 'Comfortable' },
          ]}
        />
        <label htmlFor="group-by" className="text-fg-muted">
          {isBoard ? 'Columns' : 'Group by'}
        </label>
        <select
          id="group-by"
          value={groupBy ?? ''}
          onChange={(event) => onLayoutChange({ groupBy: event.target.value || null })}
          className={SELECT}
        >
          {!isBoard && <option value="">Nothing</option>}
          {groupings.map((grouping) => (
            <option key={grouping.id} value={grouping.id}>
              {grouping.label}
            </option>
          ))}
        </select>
        {isBoard && <SortBy columns={columns} layout={layout} onLayoutChange={onLayoutChange} />}
      </div>
      <p className="mt-3 mb-1 text-xs font-medium text-fg-faint">
        {isBoard ? 'On the cards' : 'Columns'}
      </p>
      <div className="grid grid-cols-[1fr_auto] items-center gap-y-1.5">
        {orderColumns(columns, layout)
          // What the columns of a board stand for is not repeated on its cards.
          .filter((column) => column.hideable !== false && !(isBoard && column.id === groupBy))
          .map((column) => {
            const visible = !layout.hiddenColumns.includes(column.id);
            return (
              <Fragment key={column.id}>
                <span>{column.header}</span>
                <Switch
                  label={`Show ${column.header}`}
                  checked={visible}
                  onCheckedChange={() =>
                    onLayoutChange({
                      hiddenColumns: visible
                        ? [...layout.hiddenColumns, column.id]
                        : layout.hiddenColumns.filter((id) => id !== column.id),
                    })
                  }
                />
              </Fragment>
            );
          })}
      </div>
    </div>
  );
}

/** An order by several columns, which only the headers of the table can make, stays until another one is chosen. */
function SortBy<T>({
  columns,
  layout: { sorting },
  onLayoutChange,
}: Pick<ViewOptionsProps<T>, 'columns' | 'onLayoutChange'> & { layout: TableLayout }) {
  const [first, ...others] = sorting;
  const headerOf = (id: string) => columns.find((column) => column.id === id)?.header ?? id;
  const isDescending = first?.desc ?? false;
  return (
    <>
      <label htmlFor="sort-by" className="text-fg-muted">
        Sort by
      </label>
      <div className="flex items-center gap-1">
        <select
          id="sort-by"
          value={others.length > 0 ? 'several' : (first?.id ?? '')}
          onChange={({ target: { value } }) => {
            const column = columns.find(({ id }) => id === value);
            onLayoutChange({
              sorting: column ? [{ id: value, desc: column.descendingFirst ?? false }] : [],
            });
          }}
          className={`${SELECT} flex-1`}
        >
          {others.length > 0 && (
            <option value="several" disabled>
              {sorting.map(({ id }) => headerOf(id)).join(', then ')}
            </option>
          )}
          <option value="">Nothing</option>
          {columns
            .filter(({ compare }) => compare)
            .map(({ id, header }) => (
              <option key={id} value={id}>
                {header}
              </option>
            ))}
        </select>
        <IconButton
          icon={isDescending ? ArrowDown : ArrowUp}
          label={isDescending ? 'Descending' : 'Ascending'}
          disabled={!first}
          onClick={() =>
            first && onLayoutChange({ sorting: [{ ...first, desc: !first.desc }, ...others] })
          }
        />
      </div>
    </>
  );
}
