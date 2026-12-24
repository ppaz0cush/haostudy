import type { Id } from '../entities/common';
import type { Relationship } from '../entities/relationship';

export type Direction = 'any' | 'outgoing' | 'incoming';

export interface Connection {
  relationship: Relationship;
  otherId: Id;
  /** Undirected relationships count as both outgoing and incoming. */
  outgoing: boolean;
  incoming: boolean;
}

export type Adjacency = ReadonlyMap<Id, readonly Connection[]>;

const NO_CONNECTIONS: readonly Connection[] = [];

export function buildAdjacency(relationships: Iterable<Relationship>): Adjacency {
  const adjacency = new Map<Id, Connection[]>();
  const add = (id: Id, connection: Connection) => {
    const list = adjacency.get(id);
    if (list) list.push(connection);
    else adjacency.set(id, [connection]);
  };
  for (const relationship of relationships) {
    const { sourceId, targetId, directed } = relationship;
    add(sourceId, { relationship, otherId: targetId, outgoing: true, incoming: !directed });
    add(targetId, { relationship, otherId: sourceId, outgoing: !directed, incoming: true });
  }
  return adjacency;
}

export interface TraversalOptions {
  direction?: Direction;
  /** Empty or undefined means every type. */
  typeIds?: readonly Id[];
  /** Concepts that may be visited; used to leave out archived ones. */
  isVisible?: (id: Id) => boolean;
}

export function connectionsOf(
  adjacency: Adjacency,
  id: Id,
  { direction = 'any', typeIds, isVisible }: TraversalOptions = {},
): readonly Connection[] {
  const all = adjacency.get(id) ?? NO_CONNECTIONS;
  return all.filter(
    (connection) =>
      (direction === 'any' || connection[direction]) &&
      (!typeIds?.length || typeIds.includes(connection.relationship.typeId)) &&
      (!isVisible || isVisible(connection.otherId)),
  );
}

/** Breadth-first distance from the start concepts, up to `depth` hops. Starts have distance 0. */
export function neighborhood(
  adjacency: Adjacency,
  startIds: Iterable<Id>,
  depth: number,
  options: TraversalOptions = {},
): Map<Id, number> {
  const distance = new Map<Id, number>();
  let frontier: Id[] = [];
  for (const id of startIds) {
    distance.set(id, 0);
    frontier.push(id);
  }
  for (let hop = 1; hop <= depth && frontier.length > 0; hop++) {
    const next: Id[] = [];
    for (const id of frontier) {
      for (const { otherId } of connectionsOf(adjacency, id, options)) {
        if (!distance.has(otherId)) {
          distance.set(otherId, hop);
          next.push(otherId);
        }
      }
    }
    frontier = next;
  }
  return distance;
}
