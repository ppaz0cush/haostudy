import { Tags } from 'lucide-react';
import { useStore, type StoreApi } from 'zustand';
import { selectTopics, useEntities } from '@/data';
import type { Id, SearchFilter } from '@/domain';
import { FilterButton, FilterToggle } from '@/shared/ui/FilterButton';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';

/** The filters of one search. They hold as long as it is open. */
export type SearchFilterStore = StoreApi<SearchFilter>;

/** A topic that was deleted still counts, so it is still named. */
const DELETED = 'Deleted topic';

export function SearchFilters({ filters }: { filters: SearchFilterStore }) {
  const { topicIds, titlesOnly } = useStore(filters);
  const topics = useEntities((state) => state.topics);
  return (
    <>
      <FilterButton
        icon={Tags}
        label="Topic"
        summary={topicIds.map((id) => topics.get(id)?.name ?? DELETED).join(', ')}
        onOpen={(anchor) => openPopover(anchor, () => <TopicPicker filters={filters} />)}
        onClear={() => filters.setState({ topicIds: [] })}
      />
      <FilterToggle
        isOn={titlesOnly}
        title={
          titlesOnly
            ? 'What is written on pages is not searched'
            : 'Search only names, not what is written on pages'
        }
        onClick={() => filters.setState({ titlesOnly: !titlesOnly })}
      >
        Names only
      </FilterToggle>
    </>
  );
}

function TopicPicker({ filters }: { filters: SearchFilterStore }) {
  const chosen = useStore(filters, ({ topicIds }) => topicIds);
  const topics = useEntities(selectTopics);
  const gone = chosen.filter((id) => topics.every((topic) => topic.id !== id));
  return (
    <OptionPicker
      label="Topics"
      placeholder="Find a topic…"
      options={[
        ...gone.map((id) => ({ value: id, label: DELETED })),
        ...topics.map(({ id, name, color }) => ({ value: id, label: name, tone: color })),
      ]}
      value={chosen}
      onChange={(topicIds: Id[]) => filters.setState({ topicIds })}
    />
  );
}
