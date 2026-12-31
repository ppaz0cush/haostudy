import { useStore } from 'zustand';
import { useEntities, useSearchDefault, useSearchTemplates } from '@/data';
import { EMPTY_SEARCH_FILTER, isSameSearch } from '@/domain';
import { FilterToggle } from '@/shared/ui/FilterButton';
import { openMenu } from '@/shared/ui/overlays';
import { filterInWords } from './filter-words';
import type { SearchFilterStore } from './SearchFilters';
import { searchTemplateMenu } from './template-actions';

/** The saved filters of the search. A click takes them over, and another one removes them. */
export function SearchTemplates({ filters }: { filters: SearchFilterStore }) {
  const present = useStore(filters);
  const templates = useSearchTemplates();
  const preset = useSearchDefault();
  const entities = useEntities();
  return templates.map((template) => {
    const isActive = isSameSearch(present, template.filters);
    return (
      <FilterToggle
        key={template.id}
        isOn={isActive}
        title={`${template.name}\n${filterInWords(template.filters, entities)}`}
        onClick={() => filters.setState(isActive ? EMPTY_SEARCH_FILTER : template.filters)}
        onContextMenu={(event) => {
          event.preventDefault();
          openMenu(
            { x: event.clientX, y: event.clientY },
            searchTemplateMenu(template, {
              anchor: event.currentTarget,
              templates,
              preset,
              present,
            }),
          );
        }}
        className="border-solid"
      >
        <span className="max-w-44 truncate">{template.name}</span>
      </FilterToggle>
    );
  });
}
