import { Flag, Lightbulb } from 'lucide-react';
import { useRef } from 'react';
import { useEntities } from '@/data';
import type { BoardField, BoardFilter, Id } from '@/domain';
import {
  ConceptPicker,
  PRIORITY_CHOICES,
  PRIORITY_CONDITION,
  useKnowledgeCondition,
  useTopicCondition,
  wordsCondition,
} from '@/features/knowledge';
import { AdvancedFilter, type ConditionFieldChoice, type TableView } from '@/features/table-views';
import { TopicFilter } from '@/features/topics';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { ChoiceFilter } from '@/shared/ui/FilterButton';
import { SearchInput } from '@/shared/ui/Input';
import { LinkFilter } from '@/shared/ui/LinkFilter';

interface BoardFiltersProps {
  view: Pick<TableView<BoardFilter>, 'filter' | 'setFilter' | 'liveFilter'>;
}

const useBoardConditions = (): ConditionFieldChoice<BoardField>[] => [
  useTopicCondition(),
  useKnowledgeCondition(),
  PRIORITY_CONDITION,
  wordsCondition('In name or description'),
];

export function BoardFilters({ view }: BoardFiltersProps) {
  const { filter, setFilter, liveFilter } = view;
  const concepts = useEntities((state) => state.concepts);
  const conditionFields = useBoardConditions();
  const search = useRef<HTMLInputElement>(null);
  const chooseConcepts = (conceptIds: Id[]) => setFilter({ conceptIds });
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
      <LinkFilter
        icon={Lightbulb}
        label="Knowledge"
        value={liveFilter('conceptIds')}
        match={liveFilter('conceptMatch')}
        onChange={chooseConcepts}
        onMatchChange={(conceptMatch) => setFilter({ conceptMatch })}
        nameOf={(id) => concepts.get(id)?.title ?? 'Deleted concept'}
        picker={
          <ConceptPicker
            value={liveFilter('conceptIds')}
            onChange={chooseConcepts}
            canCreate={false}
          />
        }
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
    </>
  );
}
