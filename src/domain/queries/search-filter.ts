import { linksInDrawing } from '../document/links';
import type { BoardNode } from '../entities/board';
import type { Id } from '../entities/common';
import type { DrawingContent } from '../entities/drawing';
import { isSame } from '../same';
import { isNewSpace, type Space } from '../spaces';

/** What the search can be asked for. A page of the user has nothing but its name. */
export const SEARCH_TYPES = ['concept', 'question', 'board', 'topic', 'subpage'] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

/** Several values of one filter mean "any of them", and different filters mean "and". An empty one leaves everything as it is. */
export interface SearchFilter {
  types: readonly SearchType[];
  boardIds: readonly Id[];
  topicIds: readonly Id[];
  subpageIds: readonly Id[];
  /** Without what is written in the texts. */
  titlesOnly: boolean;
}

export const EMPTY_SEARCH_FILTER: SearchFilter = {
  types: [],
  boardIds: [],
  topicIds: [],
  subpageIds: [],
  titlesOnly: false,
};

/** Whether some things cannot be found at all, whatever is looked for. With only the titles, all of them still can. */
export const narrowsSearch = ({ types, boardIds, topicIds, subpageIds }: SearchFilter): boolean =>
  [types, boardIds, topicIds, subpageIds].some((chosen) => chosen.length > 0);

export const isSearchFiltered = (filter: SearchFilter): boolean =>
  narrowsSearch(filter) || filter.titlesOnly;

const inOrder = ({ titlesOnly, ...lists }: SearchFilter) => ({
  titlesOnly,
  ...Object.fromEntries(
    Object.entries(lists).map(([name, values]) => [name, [...values].toSorted()]),
  ),
});
/** In which order something was chosen makes no difference. */
export const isSameSearch = (a: SearchFilter, b: SearchFilter): boolean =>
  isSame(inOrder(a), inOrder(b));

/** What is on some boards: the concepts of the graphs, and the concepts and questions that the drawings lead to. */
export const itemsOnBoards = (
  nodes: Iterable<Pick<BoardNode, 'conceptId'>>,
  drawings: Iterable<DrawingContent>,
): Set<Id> =>
  new Set([
    ...[...nodes].map(({ conceptId }) => conceptId),
    ...[...drawings].flatMap(({ scene }) =>
      linksInDrawing(JSON.stringify(scene)).map(({ id }) => id),
    ),
  ]);

/** Something that has a title: a concept, a question, a board, a topic or a page. */
interface Searchable {
  id: Id;
  topicIds?: readonly Id[];
  subpageIds?: readonly Id[];
}

/**
 * Which things a search may show. A board, a topic and a page stand for what is on them or filed under them, and for themselves. The server has the same
 * rule for what is written in texts (`server/search/narrowing.ts`). `onBoards` is what `itemsOnBoards` says about the chosen boards.
 */
export function matchSearch(
  { types, boardIds, topicIds, subpageIds }: SearchFilter,
  onBoards: ReadonlySet<Id>,
): (type: SearchType, item: Searchable) => boolean {
  const isOfType = (type: SearchType) => types.length === 0 || types.includes(type);
  const boards = new Set(boardIds);
  const isIn = (chosen: readonly Id[], links: 'topicIds' | 'subpageIds') => {
    const ids = new Set(chosen);
    return (item: Searchable) =>
      ids.size === 0 || ids.has(item.id) || (item[links] ?? []).some((id) => ids.has(id));
  };
  const isOnTopic = isIn(topicIds, 'topicIds');
  const isOnPage = isIn(subpageIds, 'subpageIds');
  return (type, item) =>
    isOfType(type) &&
    (boards.size === 0 || boards.has(item.id) || onBoards.has(item.id)) &&
    isOnTopic(item) &&
    isOnPage(item);
}

/** Why a filter can find nothing in a workspace, because that has no such things. Null when it can. */
export function whyNeverFound(
  space: Space,
  { types, boardIds, subpageIds }: Pick<SearchFilter, 'types' | 'boardIds' | 'subpageIds'>,
): string | null {
  if (isNewSpace(space)) {
    const isAboutOld =
      types.some((type) => type !== 'concept' && type !== 'topic') ||
      boardIds.length + subpageIds.length > 0;
    return isAboutOld
      ? 'Tech and Life have no questions, boards and pages, because all of it is a concept there'
      : null;
  }
  if (space !== 'main' && types.includes('question')) {
    return `${space === 'draft' ? 'Draft' : 'The Wiki'} has no questions`;
  }
  if (space === 'wiki' && (types.includes('board') || boardIds.length > 0)) {
    return 'The Wiki has no boards';
  }
  return null;
}
