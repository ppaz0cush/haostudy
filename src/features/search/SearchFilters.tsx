import { Shapes } from 'lucide-react';
import { useStore, type StoreApi } from 'zustand';
import { selectSubpages, selectTopics, useEntities } from '@/data';
import type { Id, SearchFilter } from '@/domain';
import { PLACES as MAIN_PAGES } from '@/features/subpages';
import { IS_NEW } from '@/shared/config/space';
import { live } from '@/shared/lib/live';
import { ChoiceFilter, FilterButton, FilterToggle } from '@/shared/ui/FilterButton';
import { OptionPicker, type Option } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';
import { nameOf, PLACES, TYPES, type Place } from './filter-words';

/** The filters of one search. They hold as long as it is open. */
export type SearchFilterStore = StoreApi<SearchFilter>;

export function SearchFilters({ filters }: { filters: SearchFilterStore }) {
  const filter = useStore(filters);
  const entities = useEntities();
  return (
    <>
      {!IS_NEW && (
        <ChoiceFilter
          icon={Shapes}
          label="Type"
          options={TYPES}
          value={live(filters, ({ types }) => types)}
          onChange={(types) => filters.setState({ types })}
        />
      )}
      {PLACES.map((place) => (
        <FilterButton
          key={place.key}
          icon={place.icon}
          label={place.label}
          summary={filter[place.key].map((id) => nameOf(place, id, entities)).join(', ')}
          onOpen={(anchor) =>
            openPopover(anchor, () => <PlacePicker place={place} filters={filters} />)
          }
          onClear={() => filters.setState({ [place.key]: [] })}
        />
      ))}
      <FilterToggle
        isOn={filter.titlesOnly}
        title={
          filter.titlesOnly
            ? 'What is written in texts is not searched'
            : 'Search only titles and names, not what is written in texts'
        }
        onClick={() => filters.setState({ titlesOnly: !filter.titlesOnly })}
      >
        {IS_NEW ? 'Names only' : 'Titles only'}
      </FilterToggle>
    </>
  );
}

function PlacePicker({ place, filters }: { place: Place; filters: SearchFilterStore }) {
  const chosen = useStore(filters, (filter) => filter[place.key]);
  const options = useOptions(place);
  const gone = chosen.filter((id) => options.every(({ value }) => value !== id));
  return (
    <OptionPicker
      label={`${place.label}s`}
      placeholder={`Find a ${place.label.toLowerCase()}…`}
      options={[...gone.map((id) => ({ value: id, label: place.gone })), ...options]}
      value={chosen}
      onChange={(ids: Id[]) => filters.setState({ [place.key]: ids })}
    />
  );
}

function useOptions({ key }: Place): Option[] {
  const { boards, subpages } = useEntities();
  const topics = useEntities(selectTopics);
  const pages = useEntities(selectSubpages);
  switch (key) {
    case 'boardIds':
      return [...boards.values()]
        .toSorted((a, b) => a.name.localeCompare(b.name))
        .map(({ id, name }) => ({ value: id, label: name }));
    case 'topicIds':
      return topics.map(({ id, name, color }) => ({ value: id, label: name, tone: color }));
    case 'subpageIds':
      return pages.map(({ id, name, scope, parentId }) => ({
        value: id,
        label: name,
        hint: `in ${subpages.get(parentId ?? '')?.name ?? MAIN_PAGES[scope].name}`,
      }));
  }
}
