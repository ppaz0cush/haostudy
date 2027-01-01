import {
  buildAdjacency,
  type Concept,
  type Id,
  type Relationship,
  type RelationshipType,
} from '@/domain';
import { memoizeLatest } from '@/shared/lib/memoize';

/** What a drawing shows of the knowledge. The store of the app is one, and what strangers get is another one. */
export interface Knowledge {
  concepts: ReadonlyMap<Id, Pick<Concept, 'title'>>;
  relationships: ReadonlyMap<Id, Relationship>;
  relationshipTypes: ReadonlyMap<Id, RelationshipType>;
}

/** Every line from both of its ends, for what is drawn with and without the store of the app. */
export const adjacencyOf = memoizeLatest((relationships: ReadonlyMap<Id, Relationship>) =>
  buildAdjacency(relationships.values()),
);
