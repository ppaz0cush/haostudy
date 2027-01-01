import { X } from 'lucide-react';
import type { KeyboardEvent, RefObject } from 'react';
import { useStore } from 'zustand';
import { useSearchTemplates } from '@/data';
import { isSearchFiltered } from '@/domain';
import {
  askForSearchTemplate,
  SearchFilters,
  SearchTemplates,
  type SearchFilterStore,
} from '@/features/search';
import { IS_NEW } from '@/shared/config/space';
import { SHORTCUTS } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { Tooltip } from '@/shared/ui/Tooltip';

interface FilterRowProps {
  filters: SearchFilterStore;
  /** Where the words are typed. */
  field: RefObject<HTMLInputElement | null>;
  onClear: () => void;
}

/** What is looked for. The templates stand above it, as the views do in tables: there, none of them moves away when it is clicked. */
export function FilterRow({ filters, field, onClear }: FilterRowProps) {
  const filter = useStore(filters);
  const hasTemplates = useSearchTemplates().length > 0 && !IS_NEW;
  const isFiltered = isSearchFiltered(filter);

  /** Whoever types or goes through the results means the field, also when a button has the focus. */
  const returnToField = (event: KeyboardEvent) => {
    const isLetter = event.key.length === 1 && event.key !== ' ';
    const isCommand = event.ctrlKey || event.metaKey || event.altKey;
    const isArrow = event.key === 'ArrowDown' || event.key === 'ArrowUp';
    if ((isLetter && !isCommand) || isArrow) field.current?.focus();
  };

  return (
    <div
      role="toolbar"
      aria-label="Filters"
      tabIndex={-1}
      // The mouse leaves the focus in the field, and what a button opens gives it back there.
      onMouseDown={(event) => event.preventDefault()}
      onKeyDown={returnToField}
      className="flex shrink-0 flex-col gap-1.5 border-b border-line px-3 py-2"
    >
      {hasTemplates && (
        // The height shows the upper edge of a third line, so that nobody misses what is below.
        <div className="flex max-h-20 flex-wrap gap-1.5 overflow-y-auto">
          <SearchTemplates filters={filters} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <SearchFilters filters={filters} />
        {isFiltered && (
          <div className="ml-auto flex">
            {!IS_NEW && (
              <Button
                size="sm"
                variant="ghost"
                onClick={(event) => askForSearchTemplate(event.currentTarget, filter)}
              >
                Save as template…
              </Button>
            )}
            <Tooltip label="Search everything" shortcut={SHORTCUTS.searchEverything.keys}>
              <Button size="sm" variant="ghost" icon={X} onClick={onClear}>
                Clear filters
              </Button>
            </Tooltip>
          </div>
        )}
      </div>
    </div>
  );
}
