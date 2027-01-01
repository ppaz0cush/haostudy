import { File, Tags, Workflow } from 'lucide-react';
import type { EntityState } from '@/data';
import type { Id, SearchFilter, SearchType } from '@/domain';
import {
  CONCEPT_WORDS,
  HAS_BOARDS,
  HAS_QUESTIONS,
  IS_NEW,
  TOPIC_WORDS,
} from '@/shared/config/space';
import { capitalize } from '@/shared/lib/format';
import type { Choices } from '@/shared/ui/choices';

export const TYPES: Choices<SearchType> = [
  { value: 'concept', label: `${CONCEPT_WORDS.title}s` },
  ...(HAS_QUESTIONS ? [{ value: 'question', label: 'Questions' } as const] : []),
  ...(HAS_BOARDS ? [{ value: 'board', label: 'Boards' } as const] : []),
  { value: 'topic', label: TOPIC_WORDS.title },
  ...(IS_NEW ? [] : [{ value: 'subpage', label: 'Pages' } as const]),
];

/** The filters for which something of the user is chosen: only what is there is found. */
const ALL_PLACES = [
  { key: 'boardIds', label: 'Board', icon: Workflow, collection: 'boards', gone: 'Deleted board' },
  {
    key: 'topicIds',
    label: capitalize(TOPIC_WORDS.one),
    icon: Tags,
    collection: 'topics',
    gone: `Deleted ${TOPIC_WORDS.one}`,
  },
  { key: 'subpageIds', label: 'Page', icon: File, collection: 'subpages', gone: 'Deleted page' },
] as const;
export type Place = (typeof ALL_PLACES)[number];
export const PLACES: readonly Place[] = ALL_PLACES.filter(
  ({ key }) => key === 'topicIds' || (key === 'boardIds' ? HAS_BOARDS : !IS_NEW),
);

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
