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

export interface OwnLabel {
  /** The same for labels that only differ in capitals. */
  key: string;
  text: string;
}

const labelKey = (label: string): string => label.trim().toLowerCase();

/** What the user has written on connections instead of the name of their kind, in the order of the alphabet. */
export function ownLabels(relationships: Iterable<Pick<Relationship, 'label'>>): OwnLabel[] {
  const texts = new Map<string, string>();
  for (const { label } of relationships) {
    const key = labelKey(label);
    if (key && !texts.has(key)) texts.set(key, label.trim());
  }
  return [...texts]
    .map(([key, text]) => ({ key, text }))
    .toSorted((a, b) => a.key.localeCompare(b.key));
}

export interface TraversalOptions {
  direction?: Direction;
  /** With `labels`, a connection needs one of either. When both are empty or undefined, every connection counts. */
  typeIds?: readonly Id[];
  /** Keys from `ownLabels`. */
  labels?: readonly string[];
  /** Concepts that may be visited; used to leave out archived ones. */
  isVisible?: (id: Id) => boolean;
}

export function connectionsOf(
  adjacency: Adjacency,
  id: Id,
  { direction = 'any', typeIds = [], labels = [], isVisible }: TraversalOptions = {},
): readonly Connection[] {
  const all = adjacency.get(id) ?? NO_CONNECTIONS;
  const isEveryKind = typeIds.length === 0 && labels.length === 0;
  return all.filter(
    (connection) =>
      (direction === 'any' || connection[direction]) &&
      (isEveryKind ||
        typeIds.includes(connection.relationship.typeId) ||
        (labels.length > 0 && labels.includes(labelKey(connection.relationship.label)))) &&
      (!isVisible || isVisible(connection.otherId)),
  );
}

/** The connections among these concepts, each of them once. */
export function connectionsAmong(
  adjacency: Adjacency,
  ids: Pick<ReadonlyMap<Id, unknown>, 'has' | 'keys'>,
  options: TraversalOptions = {},
): Relationship[] {
  return [...ids.keys()].flatMap((id) =>
    connectionsOf(adjacency, id, options)
      .filter(({ relationship, otherId }) => relationship.sourceId === id && ids.has(otherId))
      .map(({ relationship }) => relationship),
  );
}

/** Connected concepts that are not on screen yet. */
export function hiddenNeighbors(
  adjacency: Adjacency,
  id: Id,
  isShown: (id: Id) => boolean,
  options: TraversalOptions = {},
): Set<Id> {
  const hidden = connectionsOf(adjacency, id, options).filter(({ otherId }) => !isShown(otherId));
  return new Set(hidden.map(({ otherId }) => otherId));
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

export interface ExplorationRequest extends TraversalOptions {
  centerId: Id;
  /**
   * What the center refers to, when it is not a concept itself but, for example, a question. These
   * concepts are the first step, whatever the direction and the types.
   */
  attachedIds?: readonly Id[];
  /** Everything within this many steps of the center is included. */
  depth: number;
  /** Concepts whose connections are included as well, in the order they were expanded. */
  expandedIds?: readonly Id[];
  /** Left out, together with everything that is only reachable through them. */
  hiddenIds?: ReadonlySet<Id>;
  limit?: number;
}

export interface Exploration {
  /** Steps from the center by concept, starting with the center itself. */
  distances: ReadonlyMap<Id, number>;
  /** How many concepts there are without the limit. */
  total: number;
}

/**
 * The surroundings of a concept across all boards. When there are more concepts than `limit`,
 * the closest ones and those with the most connections remain.
 */
export function exploreFrom(
  adjacency: Adjacency,
  {
    centerId,
    attachedIds,
    depth,
    expandedIds = [],
    hiddenIds,
    limit = Infinity,
    ...options
  }: ExplorationRequest,
): Exploration {
  const traversal: TraversalOptions = {
    ...options,
    isVisible: (id) => !hiddenIds?.has(id) && (options.isVisible?.(id) ?? true),
  };
  const reached = attachedIds
    ? new Map([[centerId, 0]])
    : neighborhood(adjacency, [centerId], depth, traversal);
  if (attachedIds) {
    const visible = attachedIds.filter((id) => traversal.isVisible?.(id));
    for (const [id, distance] of neighborhood(adjacency, visible, depth - 1, traversal)) {
      reached.set(id, distance + 1);
    }
  }
  const requested = new Set<Id>();
  for (const id of expandedIds) {
    const distance = reached.get(id);
    if (distance === undefined) continue;
    for (const { otherId } of connectionsOf(adjacency, id, traversal)) {
      requested.add(otherId);
      if (!reached.has(otherId)) reached.set(otherId, distance + 1);
    }
  }
  if (reached.size <= limit) return { distances: reached, total: reached.size };

  const ranked = [...reached].map(([id, distance]) => ({
    id,
    distance,
    // What someone explicitly asked for must not be the first to disappear.
    rank: requested.has(id) ? Math.min(distance, 1) : distance,
    links: connectionsOf(adjacency, id, traversal).filter(({ otherId }) => reached.has(otherId))
      .length,
  }));
  ranked.sort((a, b) => a.rank - b.rank || b.links - a.links);
  return {
    distances: new Map(ranked.slice(0, limit).map(({ id, distance }) => [id, distance])),
    total: reached.size,
  };
}
