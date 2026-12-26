import type { Concept } from '../entities/concept';
import type { Id, Priority, Status } from '../entities/common';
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
  archived: boolean;
}

export const EMPTY_CONCEPT_FILTER: ConceptFilter = {
  text: '',
  topicIds: [],
  topicMatch: 'any',
  statuses: [],
  priorities: [],
  document: 'any',
  connections: 'any',
  archived: false,
};

/** Values inside one property are alternatives; different properties must all match. */
export function filterConcepts(
  concepts: Iterable<Concept>,
  filter: ConceptFilter,
  isConnected: (id: Id) => boolean,
): Concept[] {
  const words = queryWords(filter.text);
  const hasTopics = matchLinks(filter.topicIds, filter.topicMatch);
  const result: Concept[] = [];
  for (const concept of concepts) {
    if ((concept.archivedAt !== null) !== filter.archived) continue;
    if (!hasTopics(concept.topicIds)) continue;
    if (filter.statuses.length > 0 && !filter.statuses.includes(concept.status)) continue;
    if (filter.priorities.length > 0 && !filter.priorities.includes(concept.priority)) continue;
    if (filter.document !== 'any' && (concept.documentId !== null) !== (filter.document === 'with'))
      continue;
    if (filter.connections === 'isolated' && isConnected(concept.id)) continue;
    if (words.length > 0 && !containsWords(`${concept.title} ${concept.description}`, words))
      continue;
    result.push(concept);
  }
  return result;
}
