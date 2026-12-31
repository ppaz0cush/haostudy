import { CalendarPlus, Clock, Flag } from 'lucide-react';
import { useRef } from 'react';
import type { BoardField, BoardFilter } from '@/domain';
import {
  KnowledgeFilter,
  PRIORITY_CHOICES,
  PRIORITY_CONDITION,
  useKnowledgeCondition,
  useTopicCondition,
  wordsCondition,
} from '@/features/knowledge';
import { AdvancedFilter, type ConditionFields, type TableView } from '@/features/table-views';
import { TopicFilter } from '@/features/topics';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { DateFilterButton } from '@/shared/ui/DateFilterButton';
import { ChoiceFilter } from '@/shared/ui/FilterButton';
import { SearchInput } from '@/shared/ui/Input';

interface BoardFiltersProps {
  view: Pick<TableView<BoardFilter>, 'filter' | 'setFilter' | 'liveFilter'>;
}

const useBoardConditions = (): ConditionFields<BoardField> => ({
  topics: useTopicCondition(),
  concepts: useKnowledgeCondition(),
  priority: PRIORITY_CONDITION,
  words: wordsCondition('In name or description'),
});

export function BoardFilters({ view }: BoardFiltersProps) {
  const { filter, setFilter, liveFilter } = view;
  const conditionFields = useBoardConditions();
  const search = useRef<HTMLInputElement>(null);
  useShortcut(SHORTCUTS.tableFilter.keys, () => search.current?.select());

  return (
    <>
      <SearchInput
        ref={search}
        value={filter.text}
        onValueChange={(text) => setFilter({ text })}
        placeholder="Filter by name or description"
        aria-label="Filter boards"
        className="w-64"
      />
      <TopicFilter
        value={liveFilter('topicIds')}
        match={liveFilter('topicMatch')}
        onChange={(topicIds) => setFilter({ topicIds })}
        onMatchChange={(topicMatch) => setFilter({ topicMatch })}
      />
      <KnowledgeFilter
        value={liveFilter('conceptIds')}
        match={liveFilter('conceptMatch')}
        onChange={(conceptIds) => setFilter({ conceptIds })}
        onMatchChange={(conceptMatch) => setFilter({ conceptMatch })}
      />
      <ChoiceFilter
        icon={Flag}
        label="Priority"
        options={PRIORITY_CHOICES}
        value={liveFilter('priorities')}
        onChange={(priorities) => setFilter({ priorities })}
      />
      <AdvancedFilter
        fields={conditionFields}
        value={liveFilter('advanced')}
        onChange={(advanced) => setFilter({ advanced })}
      />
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
