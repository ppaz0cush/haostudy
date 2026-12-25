import {
  Archive,
  CalendarClock,
  CircleDashed,
  FileText,
  Flag,
  Lightbulb,
  SignalHigh,
} from 'lucide-react';
import { useRef } from 'react';
import { useEntities } from '@/data';
import type { QuestionFilter } from '@/domain';
import {
  choiceLabels,
  openConceptPicker,
  PRIORITY_CHOICES,
  STATUS_CHOICES,
} from '@/features/knowledge';
import type { TableView } from '@/features/table-views';
import { TopicFilter } from '@/features/topics';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { FilterButton, openChoiceFilter } from '@/shared/ui/FilterButton';
import { SearchInput } from '@/shared/ui/Input';
import { openChoices } from '@/shared/ui/Property';
import { RATING_CHOICES } from './labels';

interface QuestionFiltersProps {
  view: Pick<TableView<QuestionFilter>, 'filter' | 'setFilter' | 'liveFilter'>;
  /** Inside a topic page: without filters that make no sense there. */
  embedded: boolean;
}

const AGES = [3, 7, 14, 30, 90].map((days) => ({ value: days, label: `Not in ${days} days` }));

export function QuestionFilters({ view, embedded }: QuestionFiltersProps) {
  const { filter, setFilter, liveFilter } = view;
  const concepts = useEntities((state) => state.concepts);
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
        icon={SignalHigh}
        label="Confidence"
        summary={choiceLabels(RATING_CHOICES, filter.confidences)}
        onOpen={(anchor) =>
          openChoiceFilter(anchor, RATING_CHOICES, liveFilter('confidences'), (confidences) =>
            setFilter({ confidences }),
          )
        }
        onClear={() => setFilter({ confidences: [] })}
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
      <FilterButton
        icon={Lightbulb}
        label="Knowledge"
        summary={filter.conceptIds
          .map((id) => concepts.get(id)?.title ?? 'Deleted concept')
          .join(', ')}
        onOpen={(anchor) =>
          openConceptPicker(
            anchor,
            liveFilter('conceptIds'),
            (conceptIds) => setFilter({ conceptIds }),
            { canCreate: false },
          )
        }
        onClear={() => setFilter({ conceptIds: [] })}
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
