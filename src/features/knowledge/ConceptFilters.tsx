import { Archive, CalendarPlus, CircleDashed, Clock, FileText, Flag, Unplug } from 'lucide-react';
import { useRef } from 'react';
import type { ConceptFilter } from '@/domain';
import { AdvancedFilter, type TableView } from '@/features/table-views';
import { TopicFilter } from '@/features/topics';
import { CONCEPT_WORDS, IS_WIKI } from '@/shared/config/space';
import { cn } from '@/shared/lib/cn';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { DateFilterButton } from '@/shared/ui/DateFilterButton';
import { ChoiceFilter, FilterButton } from '@/shared/ui/FilterButton';
import { SearchInput } from '@/shared/ui/Input';
import { useConceptConditions } from './condition-fields';
import { PRIORITY_CHOICES, STATUS_CHOICES } from './labels';

interface ConceptFiltersProps {
  view: Pick<TableView<ConceptFilter>, 'filter' | 'setFilter' | 'liveFilter'>;
  /** Inside a topic page: without filters that make no sense there. */
  embedded: boolean;
}

export function ConceptFilters({ view, embedded }: ConceptFiltersProps) {
  const { filter, setFilter, liveFilter } = view;
  const conditionFields = useConceptConditions();
  const search = useRef<HTMLInputElement>(null);
  useShortcut(SHORTCUTS.tableFilter.keys, () => search.current?.select());

  return (
    <>
      <SearchInput
        ref={search}
        value={filter.text}
        onValueChange={(text) => setFilter({ text })}
        placeholder="Filter by title or description"
        aria-label={`Filter ${CONCEPT_WORDS.one}s`}
        className={embedded ? 'w-48' : cn('w-64', !IS_WIKI && '@max-[86rem]:w-48')}
      />
      {!embedded && (
        <TopicFilter
          value={liveFilter('topicIds')}
          match={liveFilter('topicMatch')}
          onChange={(topicIds) => setFilter({ topicIds })}
          onMatchChange={(topicMatch) => setFilter({ topicMatch })}
        />
      )}
      {!IS_WIKI && (
        <>
          <ChoiceFilter
            icon={CircleDashed}
            label="Status"
            options={STATUS_CHOICES}
            value={liveFilter('statuses')}
            onChange={(statuses) => setFilter({ statuses })}
          />
          <ChoiceFilter
            icon={Flag}
            label="Priority"
            options={PRIORITY_CHOICES}
            value={liveFilter('priorities')}
            onChange={(priorities) => setFilter({ priorities })}
          />
        </>
      )}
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
      {!IS_WIKI && (
        <>
          <FilterButton
            icon={Unplug}
            label="Not connected"
            summary={filter.connections === 'isolated' ? 'Yes' : ''}
            onOpen={() =>
              setFilter({ connections: filter.connections === 'isolated' ? 'any' : 'isolated' })
            }
            onClear={() => setFilter({ connections: 'any' })}
          />
          <AdvancedFilter
            fields={conditionFields}
            value={liveFilter('advanced')}
            onChange={(advanced) => setFilter({ advanced })}
          />
        </>
      )}
      {!embedded && (
        <FilterButton
          icon={Archive}
          label="Archived"
          summary={filter.archived ? 'Yes' : ''}
          onOpen={() => setFilter({ archived: !filter.archived })}
          onClear={() => setFilter({ archived: false })}
        />
      )}
      <DateFilterButton
        icon={Clock}
        label="Modified"
        value={liveFilter('updated')}
        onChange={(updated) => setFilter({ updated })}
        isMinor={!IS_WIKI}
      />
      <DateFilterButton
        icon={CalendarPlus}
        label="Created"
        value={liveFilter('created')}
        onChange={(created) => setFilter({ created })}
        isMinor={!IS_WIKI}
      />
    </>
  );
}
