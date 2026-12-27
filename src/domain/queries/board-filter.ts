import type { Board } from '../entities/board';
import type { Id } from '../entities/common';
import {
  linkFact,
  matchConditions,
  NO_CONDITIONS,
  type BoardField,
  type Conditions,
  type Fact,
} from './conditions';
import { matchLinks, type LinkMatch } from './link-match';
import { containsWords, queryWords } from './text';

export interface BoardFilter {
  text: string;
  topicIds: Id[];
  topicMatch: LinkMatch;
  /** The concepts on the board. */
  conceptIds: Id[];
  conceptMatch: LinkMatch;
  advanced: Conditions<BoardField>;
}

export const EMPTY_BOARD_FILTER: BoardFilter = {
  text: '',
  topicIds: [],
  topicMatch: 'any',
  conceptIds: [],
  conceptMatch: 'any',
  advanced: NO_CONDITIONS,
};

type ConceptsOn = (boardId: Id) => readonly Id[];

const wordsOf = ({ name, description }: Board) => `${name} ${description}`;

const factsWith = (conceptsOn: ConceptsOn): Record<BoardField, Fact<Board>> => ({
  topics: linkFact(({ topicIds }) => topicIds),
  concepts: linkFact(({ id }) => conceptsOn(id)),
  words: {
    has: ([text]) => {
      const words = queryWords(String(text));
      return (board) => containsWords(wordsOf(board), words);
    },
  },
});

/** Different properties must all match, and so must the advanced filter. */
export function filterBoards(
  boards: Iterable<Board>,
  filter: BoardFilter,
  conceptsOn: ConceptsOn,
): Board[] {
  const words = queryWords(filter.text);
  const hasTopics = matchLinks(filter.topicIds, filter.topicMatch);
  const hasConcepts = matchLinks(filter.conceptIds, filter.conceptMatch);
  const meetsConditions = matchConditions(filter.advanced, factsWith(conceptsOn));
  return [...boards].filter(
    (board) =>
      hasTopics(board.topicIds) &&
      hasConcepts(conceptsOn(board.id)) &&
      containsWords(wordsOf(board), words) &&
      meetsConditions(board),
  );
}
