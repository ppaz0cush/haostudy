import { Archive, CircleDashed, FileText, Flag, Unplug } from 'lucide-react';
import { useRef } from 'react';
import type { ConceptFilter } from '@/domain';
import type { TableView } from '@/features/table-views';
import { TopicFilter } from '@/features/topics';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { FilterButton, openChoiceFilter } from '@/shared/ui/FilterButton';
import { SearchInput } from '@/shared/ui/Input';
import { choiceLabels, PRIORITY_CHOICES, STATUS_CHOICES } from './labels';

interface ConceptFiltersProps {
  view: Pick<TableView<ConceptFilter>, 'filter' | 'setFilter' | 'liveFilter'>;
  /** Inside a topic page: without filters that make no sense there. */
  embedded: boolean;
}

export function ConceptFilters({ view, embedded }: ConceptFiltersProps) {
  const { filter, setFilter, liveFilter } = view;
  const search = useRef<HTMLInputElement>(null);
  useShortcut(SHORTCUTS.tableFilter.keys, () => search.current?.select());

  return (
    <>
      <SearchInput
        ref={search}
        value={filter.text}
        onValueChange={(text) => setFilter({ text })}
        placeholder="Filter by title or description"
        aria-label="Filter concepts"
        className={embedded ? 'w-48' : 'w-64'}
      />
      {!embedded && (
        <TopicFilter
          value={liveFilter('topicIds')}
          onChange={(topicIds) => setFilter({ topicIds })}
        />
      )}
      <FilterButton
        icon={CircleDashed}
        label="Status"
        summary={choiceLabels(STATUS_CHOICES, filter.statuses)}
        onOpen={(anchor) =>
          openChoiceFilter(anchor, STATUS_CHOICES, liveFilter('statuses'), (statuses) =>
            setFilter({ statuses }),
          )
        }
        onClear={() => setFilter({ statuses: [] })}
      />
      <FilterButton
        icon={Flag}
        label="Priority"
        summary={choiceLabels(PRIORITY_CHOICES, filter.priorities)}
        onOpen={(anchor) =>
          openChoiceFilter(anchor, PRIORITY_CHOICES, liveFilter('priorities'), (priorities) =>
            setFilter({ priorities }),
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
        label="Not connected"
        summary={filter.connections === 'isolated' ? 'Yes' : ''}
        onOpen={() =>
          setFilter({ connections: filter.connections === 'isolated' ? 'any' : 'isolated' })
        }
        onClear={() => setFilter({ connections: 'any' })}
      />
      {!embedded && (
        <FilterButton
          icon={Archive}
          label="Archived"
          summary={filter.archived ? 'Yes' : ''}
          onOpen={() => setFilter({ archived: !filter.archived })}
          onClear={() => setFilter({ archived: false })}
        />
      )}
    </>
  );
}
