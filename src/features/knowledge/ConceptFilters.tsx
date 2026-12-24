import { Archive, CircleDashed, FileText, Flag, Tags, Unplug } from 'lucide-react';
import { useRef } from 'react';
import { useEntities } from '@/data';
import type { ConceptFilter } from '@/domain';

import { openTopicPicker } from '@/features/topics';
import { live } from '@/shared/lib/live';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { FilterButton, openChoiceFilter } from '@/shared/ui/FilterButton';
import { SearchInput } from '@/shared/ui/Input';
import { choiceOf, PRIORITY_CHOICES, STATUS_CHOICES } from './labels';
import { conceptTableView } from './concept-table';

interface ConceptFiltersProps {
  filter: ConceptFilter;
  setFilter: (patch: Partial<ConceptFilter>) => void;
  isFiltered: boolean;
  onClear: () => void;
}

const { store } = conceptTableView;

export function ConceptFilters({ filter, setFilter, isFiltered, onClear }: ConceptFiltersProps) {
  const topics = useEntities((state) => state.topics);
  const search = useRef<HTMLInputElement>(null);
  useShortcut(SHORTCUTS.tableFilter.keys, () => search.current?.select());

  return (
    <div className="@container flex shrink-0 items-center gap-1.5 px-3 py-2">
      <SearchInput
        ref={search}
        value={filter.text}
        onValueChange={(text) => setFilter({ text })}
        placeholder="Filter by title or description"
        aria-label="Filter concepts"
        className="w-64 min-w-32"
      />
      <FilterButton
        icon={Tags}
        label="Topic"
        summary={filter.topicIds.map((id) => topics.get(id)?.name ?? 'Deleted topic').join(', ')}
        onOpen={(anchor) =>
          openTopicPicker(
            anchor,
            live(store, (state) => state.filter.topicIds),
            (topicIds) => setFilter({ topicIds }),
            { canCreate: false },
          )
        }
        onClear={() => setFilter({ topicIds: [] })}
      />
      <FilterButton
        icon={CircleDashed}
        label="Status"
        summary={filter.statuses.map((value) => choiceOf(STATUS_CHOICES, value).label).join(', ')}
        onOpen={(anchor) =>
          openChoiceFilter(
            anchor,
            STATUS_CHOICES,
            live(store, (state) => state.filter.statuses),
            (statuses) => setFilter({ statuses }),
          )
        }
        onClear={() => setFilter({ statuses: [] })}
      />
      <FilterButton
        icon={Flag}
        label="Priority"
        summary={filter.priorities
          .map((value) => choiceOf(PRIORITY_CHOICES, value).label)
          .join(', ')}
        onOpen={(anchor) =>
          openChoiceFilter(
            anchor,
            PRIORITY_CHOICES,
            live(store, (state) => state.filter.priorities),
            (priorities) => setFilter({ priorities }),
          )
        }
        onClear={() => setFilter({ priorities: [] })}
      />
      <FilterButton
        icon={FileText}
        label="Document"
        summary={{ any: '', with: 'Written', without: 'Missing' }[filter.document]}
        onOpen={() =>
          setFilter({
            document: ({ any: 'with', with: 'without', without: 'any' } as const)[filter.document],
          })
        }
        onClear={() => setFilter({ document: 'any' })}
      />
      <FilterButton
        icon={Unplug}
        label="Isolated"
        summary={filter.connections === 'isolated' ? 'Yes' : ''}
        onOpen={() =>
          setFilter({ connections: filter.connections === 'isolated' ? 'any' : 'isolated' })
        }
        onClear={() => setFilter({ connections: 'any' })}
      />
      <FilterButton
        icon={Archive}
        label="Archived"
        summary={filter.archived ? 'Yes' : ''}
        onOpen={() => setFilter({ archived: !filter.archived })}
        onClear={() => setFilter({ archived: false })}
      />
      {isFiltered && (
        <Button size="sm" variant="ghost" onClick={onClear}>
          Clear filters
        </Button>
      )}
    </div>
  );
}
