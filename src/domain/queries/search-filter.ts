import type { Id } from '../entities/common';

/** What the search can be asked for. */
export const SEARCH_TYPES = ['concept', 'topic'] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

/** Several values of one filter mean "any of them", and different filters mean "and". An empty one leaves everything as it is. */
export interface SearchFilter {
  types: readonly SearchType[];
  topicIds: readonly Id[];
  /** Without what is written in the texts. */
  titlesOnly: boolean;
}

export const EMPTY_SEARCH_FILTER: SearchFilter = { types: [], topicIds: [], titlesOnly: false };

/** Whether some things cannot be found at all, whatever is looked for. With only the titles, all of them still can. */
export const narrowsSearch = ({ types, topicIds }: SearchFilter): boolean =>
  types.length + topicIds.length > 0;

export const isSearchFiltered = (filter: SearchFilter): boolean =>
  narrowsSearch(filter) || filter.titlesOnly;

/** Something that has a title: a concept or a topic. */
interface Searchable {
  id: Id;
  topicIds?: readonly Id[];
}

/**
 * Which things a search may show. A topic stands for what is filed under it, and for itself. The server has the same rule for what is written in texts
 * (`server/search/narrowing.ts`).
 */
export function matchSearch({
  types,
  topicIds,
}: SearchFilter): (type: SearchType, item: Searchable) => boolean {
  const topics = new Set(topicIds);
  return (type, item) =>
    (types.length === 0 || types.includes(type)) &&
    (topics.size === 0 ||
      topics.has(item.id) ||
      (item.topicIds ?? []).some((id) => topics.has(id)));
}
