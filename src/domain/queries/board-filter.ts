import type { Board } from '../entities/board';
import type { Id, Priority } from '../entities/common';
import {
  linkFact,
  matchConditions,
  NO_CONDITIONS,
  valueFact,
  type BoardField,
  type Conditions,
  type Fact,
} from './conditions';
import { ANY_DATE, matchesDate, type DateFilter } from './date-filter';
import { matchLinks, type LinkMatch } from './link-match';
import { containsWords, queryWords } from './text';

export interface BoardFilter {
  text: string;
  topicIds: Id[];
  topicMatch: LinkMatch;
  /** The concepts on the board. */
  conceptIds: Id[];
  conceptMatch: LinkMatch;
  priorities: Priority[];
  updated: DateFilter;
  created: DateFilter;
  advanced: Conditions<BoardField>;
}

export const EMPTY_BOARD_FILTER: BoardFilter = {
  text: '',
  topicIds: [],
  topicMatch: 'any',
  conceptIds: [],
  conceptMatch: 'any',
  priorities: [],
  updated: ANY_DATE,
  created: ANY_DATE,
  advanced: NO_CONDITIONS,
};

type ConceptsOn = (boardId: Id) => readonly Id[];

const wordsOf = ({ name, description }: Board) => `${name} ${description}`;

const factsWith = (conceptsOn: ConceptsOn): Record<BoardField, Fact<Board>> => ({
  topics: linkFact(({ topicIds }) => topicIds),
  concepts: linkFact(({ id }) => conceptsOn(id)),
  priority: valueFact(({ priority }) => priority),
  words: {
    has: ([text]) => {
      const words = queryWords(String(text));
      return (board) => containsWords(wordsOf(board), words);
    },
  },
});

/** Values inside one property are alternatives; different properties must all match, and so must the advanced filter. */
export function filterBoards(
  boards: Iterable<Board>,
  filter: BoardFilter,
  conceptsOn: ConceptsOn,
  now: number = Date.now(),
): Board[] {
  const words = queryWords(filter.text);
  const hasTopics = matchLinks(filter.topicIds, filter.topicMatch);
  const hasConcepts = matchLinks(filter.conceptIds, filter.conceptMatch);
  const meetsConditions = matchConditions(filter.advanced, factsWith(conceptsOn));
  const today = new Date(now);
  return [...boards].filter(
    (board) =>
      hasTopics(board.topicIds) &&
      hasConcepts(conceptsOn(board.id)) &&
      (filter.priorities.length === 0 || filter.priorities.includes(board.priority)) &&
      matchesDate(board.updatedAt, filter.updated, today) &&
      matchesDate(board.createdAt, filter.created, today) &&
      containsWords(wordsOf(board), words) &&
      meetsConditions(board),
  );
}
