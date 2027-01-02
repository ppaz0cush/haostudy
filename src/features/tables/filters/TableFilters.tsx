import { FilterX, ListFilter, Plus } from 'lucide-react';
import { useRef } from 'react';
import { EMPTY_TABLE_FILTER, isSame, type TableContext } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { FilterButton } from '@/shared/ui/FilterButton';
import { SearchInput } from '@/shared/ui/Input';
import type { MenuEntry } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { changeFilter, type OpenTableView } from '../open-view';
import { useFieldFilters } from './field-filters';
import { useReadyMadeFilters } from './ready-made-filters';
import type { SimpleFilter } from './simple-filter';

export const isFiltered = ({ filter }: OpenTableView): boolean =>
  !isSame(filter, EMPTY_TABLE_FILTER);

export const clearFilter = (view: OpenTableView): void =>
  changeFilter(view, { ...EMPTY_TABLE_FILTER, rules: undefined });

interface TableFiltersProps {
  view: OpenTableView;
  context: TableContext;
}

/**
 * The buttons for every day, those of all other fields behind “More”, and “Advanced” for and, or and not. Beside the side panel in a small window, all of them are in the menu of a single button. Everything that
 * is chosen is stored in the table view at once.
 */
export function TableFilters({ view, context }: TableFiltersProps) {
  const search = useRef<HTMLInputElement>(null);
  useShortcut(SHORTCUTS.tableFilter.keys, () => search.current?.select());
  const { everyDay, others: fields } = useFieldFilters(view);
  const { dates, advanced } = useReadyMadeFilters(view, context);
  const all = [...everyDay, ...dates, ...fields, advanced];
  const used = all.filter(({ summary }) => summary !== '').length;

  return (
    <>
      <SearchInput
        ref={search}
        value={view.filter.text}
        onValueChange={(text) => changeFilter(view, { text })}
        placeholder="Filter by name"
        aria-label="Filter by name"
        className="w-52 @max-[72rem]:w-40 @max-xl:w-32 @max-md:w-auto @max-md:min-w-0 @max-md:flex-1"
      />
      <div className="@md:hidden">
        <FilterButton
          icon={ListFilter}
          label="Filters"
          title="Filters"
          summary={used > 0 ? String(used) : ''}
          onOpen={(anchor) =>
            openMenu(anchor, filterMenu([...everyDay, ...dates], fields, advanced, anchor))
          }
          onClear={() => clearFilter(view)}
        />
      </div>
      <div className="contents @max-md:hidden">
        {everyDay.map((filter) => (
          <Filter key={filter.name} filter={filter} />
        ))}
        {dates.map((filter) => (
          // In a narrow table, one row has to be enough. “Advanced” asks for the same dates.
          <span key={filter.name} className={cn(!filter.summary && '@max-3xl:hidden')}>
            <Filter filter={filter} isMinor />
          </span>
        ))}
        <FilterButton
          icon={Plus}
          label="More"
          title="Filter by another field"
          summary=""
          onOpen={(anchor) => openMenu(anchor, fieldEntries(fields, anchor))}
          onClear={() => {}}
        />
        {/* Behind “More”, which would move away with its popover otherwise when a button appears. */}
        {fields.map(
          (filter) => filter.summary !== '' && <Filter key={filter.name} filter={filter} />,
        )}
        <Filter filter={advanced} />
        {isFiltered(view) && (
          <Button
            size="sm"
            variant="ghost"
            icon={FilterX}
            title="Clear filters"
            onClick={() => clearFilter(view)}
          >
            <span className="@max-[72rem]:sr-only">Clear filters</span>
          </Button>
        )}
      </div>
    </>
  );
}

const Filter = ({ filter, isMinor }: { filter: SimpleFilter; isMinor?: boolean }) => {
  const { label, title, icon, summary, open, clear } = filter;
  const look = { label, title, icon, summary, isMinor };
  return <FilterButton {...look} onOpen={open} onClear={clear} />;
};

const toEntry = ({ label, icon, summary, open }: SimpleFilter, anchor: HTMLElement): MenuEntry => ({
  label,
  icon,
  hint: summary,
  checked: summary !== '',
  onSelect: () => open(anchor),
});

/** First the fields that the user has made. */
function fieldEntries(fields: readonly SimpleFilter[], anchor: HTMLElement): MenuEntry[] {
  const [own, others] = [true, false].map((isOwn) =>
    fields.filter((field) => field.isOwn === isOwn).map((field) => toEntry(field, anchor)),
  ) as [MenuEntry[], MenuEntry[]];
  return [...own, ...(own.length > 0 ? [{ type: 'separator' as const }] : []), ...others];
}

const filterMenu = (
  readyMade: readonly SimpleFilter[],
  fields: readonly SimpleFilter[],
  advanced: SimpleFilter,
  anchor: HTMLElement,
): MenuEntry[] => [
  ...readyMade.map((filter) => toEntry(filter, anchor)),
  { type: 'separator' },
  ...fieldEntries(fields, anchor),
  { type: 'separator' },
  toEntry(advanced, anchor),
];
