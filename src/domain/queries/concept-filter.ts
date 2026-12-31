import type { Concept } from '../entities/concept';
import type { Id, Priority, Status } from '../entities/common';
import {
  linkFact,
  matchConditions,
  NO_CONDITIONS,
  valueFact,
  type ConceptField,
  type Conditions,
  type Fact,
} from './conditions';
import { ANY_DATE, matchesDate, type DateFilter } from './date-filter';
import { matchLinks, type LinkMatch } from './link-match';
import { containsWords, queryWords } from './text';

export interface ConceptFilter {
  text: string;
  topicIds: Id[];
  topicMatch: LinkMatch;
  statuses: Status[];
  priorities: Priority[];
  document: 'any' | 'with' | 'without';
  connections: 'any' | 'isolated';
  updated: DateFilter;
  created: DateFilter;
  archived: boolean;
  advanced: Conditions<ConceptField>;
}

export const EMPTY_CONCEPT_FILTER: ConceptFilter = {
  text: '',
  topicIds: [],
  topicMatch: 'any',
  statuses: [],
  priorities: [],
  document: 'any',
  connections: 'any',
  updated: ANY_DATE,
  created: ANY_DATE,
  archived: false,
  advanced: NO_CONDITIONS,
};

const wordsOf = ({ title, description }: Concept) => `${title} ${description}`;

const factsWith = (isConnected: (id: Id) => boolean): Record<ConceptField, Fact<Concept>> => ({
  topics: linkFact(({ topicIds }) => topicIds),
  status: valueFact(({ status }) => status),
  priority: valueFact(({ priority }) => priority),
  document: { isFilled: ({ documentId }) => documentId !== null },
  connections: { isFilled: ({ id }) => isConnected(id) },
  words: {
    has: ([text]) => {
      const words = queryWords(String(text));
      return (concept) => containsWords(wordsOf(concept), words);
    },
  },
});

/** Values inside one property are alternatives; different properties must all match, and so must the advanced filter. */
export function filterConcepts(
  concepts: Iterable<Concept>,
  filter: ConceptFilter,
  isConnected: (id: Id) => boolean,
  now: number = Date.now(),
): Concept[] {
  const words = queryWords(filter.text);
  const hasTopics = matchLinks(filter.topicIds, filter.topicMatch);
  const meetsConditions = matchConditions(filter.advanced, factsWith(isConnected));
  const today = new Date(now);
  const result: Concept[] = [];
  for (const concept of concepts) {
    if ((concept.archivedAt !== null) !== filter.archived) continue;
    if (!hasTopics(concept.topicIds)) continue;
    if (filter.statuses.length > 0 && !filter.statuses.includes(concept.status)) continue;
    if (filter.priorities.length > 0 && !filter.priorities.includes(concept.priority)) continue;
    if (filter.document !== 'any' && (concept.documentId !== null) !== (filter.document === 'with'))
      continue;
    if (filter.connections === 'isolated' && isConnected(concept.id)) continue;
    if (!matchesDate(concept.updatedAt, filter.updated, today)) continue;
    if (!matchesDate(concept.createdAt, filter.created, today)) continue;
    if (words.length > 0 && !containsWords(wordsOf(concept), words)) continue;
    if (!meetsConditions(concept)) continue;
    result.push(concept);
  }
  return result;
}
