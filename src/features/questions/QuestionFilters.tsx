import {
  Archive,
  CalendarClock,
  CalendarPlus,
  CircleDashed,
  Clock,
  FileText,
  Flag,
  SignalHigh,
} from 'lucide-react';
import { useRef } from 'react';
import type { QuestionFilter } from '@/domain';
import { KnowledgeFilter, PRIORITY_CHOICES, STATUS_CHOICES } from '@/features/knowledge';
import { AdvancedFilter, type TableView } from '@/features/table-views';
import { TopicFilter } from '@/features/topics';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { DateFilterButton } from '@/shared/ui/DateFilterButton';
import { ChoiceFilter, FilterButton } from '@/shared/ui/FilterButton';
import { SearchInput } from '@/shared/ui/Input';
import { openChoices } from '@/shared/ui/choices';
import { useQuestionConditions } from './condition-fields';
import { RATING_CHOICES } from './labels';

interface QuestionFiltersProps {
  view: Pick<TableView<QuestionFilter>, 'filter' | 'setFilter' | 'liveFilter'>;
  /** Inside a topic page: without filters that make no sense there. */
  embedded: boolean;
}

const AGES = [3, 7, 14, 30, 90].map((days) => ({ value: days, label: `Not in ${days} days` }));

export function QuestionFilters({ view, embedded }: QuestionFiltersProps) {
  const { filter, setFilter, liveFilter } = view;
  const conditionFields = useQuestionConditions();
  const search = useRef<HTMLInputElement>(null);
  useShortcut(SHORTCUTS.tableFilter.keys, () => search.current?.select());

  return (
    <>
      <SearchInput
        ref={search}
        value={filter.text}
        onValueChange={(text) => setFilter({ text })}
        placeholder="Filter questions"
        aria-label="Filter questions"
        className={embedded ? 'w-48' : 'w-64 @max-[86rem]:w-44'}
      />
      {!embedded && (
        <TopicFilter
          value={liveFilter('topicIds')}
          match={liveFilter('topicMatch')}
          onChange={(topicIds) => setFilter({ topicIds })}
          onMatchChange={(topicMatch) => setFilter({ topicMatch })}
        />
      )}
      <ChoiceFilter
        icon={CircleDashed}
        label="Status"
        options={STATUS_CHOICES}
        value={liveFilter('statuses')}
        onChange={(statuses) => setFilter({ statuses })}
      />
      <ChoiceFilter
        icon={SignalHigh}
        label="Confidence"
        options={RATING_CHOICES}
        value={liveFilter('confidences')}
        onChange={(confidences) => setFilter({ confidences })}
      />
      <ChoiceFilter
        icon={Flag}
        label="Priority"
        options={PRIORITY_CHOICES}
        value={liveFilter('priorities')}
        onChange={(priorities) => setFilter({ priorities })}
      />
      <FilterButton
        icon={CalendarClock}
        label="Reviewed"
        summary={
          filter.notReviewedForDays === null ? '' : `Not in ${filter.notReviewedForDays} days`
        }
        onOpen={(anchor) =>
          openChoices(anchor, AGES, filter.notReviewedForDays ?? undefined, (days) =>
            setFilter({ notReviewedForDays: days }),
          )
        }
        onClear={() => setFilter({ notReviewedForDays: null })}
      />
      <KnowledgeFilter
        value={liveFilter('conceptIds')}
        match={liveFilter('conceptMatch')}
        onChange={(conceptIds) => setFilter({ conceptIds })}
        onMatchChange={(conceptMatch) => setFilter({ conceptMatch })}
      />
      <FilterButton
        icon={FileText}
        label="Answer"
        summary={{ any: '', with: 'Written', without: 'Missing' }[filter.answer]}
        onOpen={() =>
          setFilter({
            answer: ({ any: 'without', without: 'with', with: 'any' } as const)[filter.answer],
          })
        }
        onClear={() => setFilter({ answer: 'any' })}
      />
      <AdvancedFilter
        fields={conditionFields}
        value={liveFilter('advanced')}
        onChange={(advanced) => setFilter({ advanced })}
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
      <DateFilterButton
        icon={Clock}
        label="Modified"
        value={liveFilter('updated')}
        onChange={(updated) => setFilter({ updated })}
      />
      <DateFilterButton
        icon={CalendarPlus}
        label="Created"
        value={liveFilter('created')}
        onChange={(created) => setFilter({ created })}
      />
    </>
  );
}
