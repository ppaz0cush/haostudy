import { buildAdjacency, type Id, type Relationship } from '@/domain';
import { memoizeLatest } from '@/shared/lib/memoize';

/** Every line from both of its ends, for what is drawn with and without the store of the app. */
export const adjacencyOf = memoizeLatest((relationships: ReadonlyMap<Id, Relationship>) =>
  buildAdjacency(relationships.values()),
);
