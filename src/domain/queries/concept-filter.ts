import type { Concept, ConceptStatus } from '../entities/concept';
import type { Id, Priority } from '../entities/common';
import { containsWords, queryWords } from './text';

export interface ConceptFilter {
  text: string;
  topicIds: Id[];
  statuses: ConceptStatus[];
  priorities: Priority[];
  document: 'any' | 'with' | 'without';
  connections: 'any' | 'isolated';
  archived: boolean;
}

export const EMPTY_CONCEPT_FILTER: ConceptFilter = {
  text: '',
  topicIds: [],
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
  const topics = new Set(filter.topicIds);
  const result: Concept[] = [];
  for (const concept of concepts) {
    if ((concept.archivedAt !== null) !== filter.archived) continue;
    if (topics.size > 0 && !concept.topicIds.some((id) => topics.has(id))) continue;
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
