import { File, Tags, Workflow } from 'lucide-react';
import type { EntityState } from '@/data';
import type { Id, SearchFilter, SearchType } from '@/domain';
import { HAS_QUESTIONS } from '@/shared/config/space';
import type { Choices } from '@/shared/ui/choices';

export const TYPES: Choices<SearchType> = [
  { value: 'concept', label: 'Concepts' },
  ...(HAS_QUESTIONS ? [{ value: 'question', label: 'Questions' } as const] : []),
  { value: 'board', label: 'Boards' },
  { value: 'topic', label: 'Topics' },
  { value: 'subpage', label: 'Pages' },
];

/** The filters for which something of the user is chosen: only what is there is found. */
export const PLACES = [
  { key: 'boardIds', label: 'Board', icon: Workflow, collection: 'boards', gone: 'Deleted board' },
  { key: 'topicIds', label: 'Topic', icon: Tags, collection: 'topics', gone: 'Deleted topic' },
  { key: 'subpageIds', label: 'Page', icon: File, collection: 'subpages', gone: 'Deleted page' },
] as const;
export type Place = (typeof PLACES)[number];

/** What a filter can lead to. */
export type Named = Pick<EntityState, Place['collection']>;

/** What was deleted still counts, so it is still named. */
export const nameOf = (place: Place, id: Id, named: Named): string =>
  named[place.collection].get(id)?.name ?? place.gone;

/** Everything that a filter asks for, in one line. */
export function filterInWords(filter: SearchFilter, named: Named): string {
  const types = TYPES.filter(({ value }) => filter.types.includes(value));
  return [
    types.map(({ label }) => label).join(', '),
    ...PLACES.map((place) => {
      const names = filter[place.key].map((id) => nameOf(place, id, named));
      return names.length > 0 ? `${place.label}: ${names.join(', ')}` : '';
    }),
    filter.titlesOnly ? 'Titles only' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
