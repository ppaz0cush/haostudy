import { Settings2 } from 'lucide-react';
import { Fragment } from 'react';
import type { TableLayout } from '@/domain';
import { useLive, type Live } from '@/shared/lib/live';
import { setPreferences, usePreferences } from '@/shared/preferences';
import { Button } from '@/shared/ui/Button';
import { Segmented, Switch } from '@/shared/ui/controls';
import { orderColumns, type DataTableColumn, type TableGrouping } from '@/shared/ui/data-table';
import { openPopover } from '@/shared/ui/overlays';

interface ViewOptionsProps<T> {
  columns: readonly DataTableColumn<T>[];
  groupings: readonly TableGrouping<T>[];
  layout: Live<TableLayout>;
  onLayoutChange: (patch: Partial<TableLayout>) => void;
}

/** Grouping, row height and visible columns. */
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
  onLayoutChange,
}: ViewOptionsProps<T>) {
  const layout = useLive(liveLayout);
  const density = usePreferences((state) => state.density);
  return (
    <div className="w-68 p-3">
      <div className="grid grid-cols-[5rem_1fr] items-center gap-y-2">
        <span className="text-fg-muted">Rows</span>
        <Segmented
          label="Row height"
          value={density}
          onValueChange={(value) => setPreferences({ density: value })}
          options={[
            { value: 'compact', label: 'Compact' },
            { value: 'comfortable', label: 'Comfortable' },
          ]}
        />
        <label htmlFor="group-by" className="text-fg-muted">
          Group by
        </label>
        <select
          id="group-by"
          value={layout.groupBy ?? ''}
          onChange={(event) => onLayoutChange({ groupBy: event.target.value || null })}
          className="h-7 rounded-md border border-line-strong bg-raised px-1.5"
        >
          <option value="">Nothing</option>
          {groupings.map((grouping) => (
            <option key={grouping.id} value={grouping.id}>
              {grouping.label}
            </option>
          ))}
        </select>
      </div>
      <p className="mt-3 mb-1 text-xs font-medium text-fg-faint">Columns</p>
      <div className="grid grid-cols-[1fr_auto] items-center gap-y-1.5">
        {orderColumns(columns, layout)
          .filter((column) => column.hideable !== false)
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
