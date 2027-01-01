import { X } from 'lucide-react';
import type { KeyboardEvent, RefObject } from 'react';
import { useStore } from 'zustand';
import { isSearchFiltered } from '@/domain';
import { SearchFilters, type SearchFilterStore } from '@/features/search';
import { SHORTCUTS } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { Tooltip } from '@/shared/ui/Tooltip';

interface FilterRowProps {
  filters: SearchFilterStore;
  /** Where the words are typed. */
  field: RefObject<HTMLInputElement | null>;
  onClear: () => void;
}

/** What is looked for. */
export function FilterRow({ filters, field, onClear }: FilterRowProps) {
  const filter = useStore(filters);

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
      className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line px-3 py-2"
    >
      <SearchFilters filters={filters} />
      {isSearchFiltered(filter) && (
        <div className="ml-auto flex">
          <Tooltip label="Search everything" shortcut={SHORTCUTS.searchEverything.keys}>
            <Button size="sm" variant="ghost" icon={X} onClick={onClear}>
              Clear filters
            </Button>
          </Tooltip>
        </div>
      )}
    </div>
  );
}
