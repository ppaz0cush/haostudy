import {
  buildAdjacency,
  indexBy,
  type Adjacency,
  type Concept,
  type Id,
  type RelationshipType,
  type Topic,
} from '@/domain';
import { memoizeLatest } from '@/shared/lib/memoize';
import { useEntities, type EntityState } from './entity-store';

/**
 * Derived lookups shared by all features. Each is rebuilt only when its collection changes, so
 * components can use them freely: `useEntities(selectAdjacency)`.
 */
const adjacency = memoizeLatest((relationships: EntityState['relationships']) =>
  buildAdjacency(relationships.values()),
);
export const selectAdjacency = (state: Pick<EntityState, 'relationships'>): Adjacency =>
  adjacency(state.relationships);

const conceptsByTopic = memoizeLatest((concepts: EntityState['concepts']) =>
  indexBy(concepts.values(), ({ topicIds }) => topicIds),
);
export const selectConceptsByTopic = (state: EntityState): ReadonlyMap<Id, readonly Concept[]> =>
  conceptsByTopic(state.concepts);

const byOrder = <T extends { order: number }>(records: ReadonlyMap<Id, T>): T[] =>
  [...records.values()].toSorted((a, b) => a.order - b.order);

const sortedTopics = memoizeLatest(byOrder<Topic>);
export const selectTopics = (state: EntityState): readonly Topic[] => sortedTopics(state.topics);

const sortedKinds = memoizeLatest(byOrder<RelationshipType>);
export const selectRelationshipTypes = (state: EntityState): readonly RelationshipType[] =>
  sortedKinds(state.relationshipTypes);

export const useConcept = (id: Id | null | undefined): Concept | undefined =>
  useEntities((state) => (id ? state.concepts.get(id) : undefined));
