import type { Adjacency, Concept, Id, Relationship, RelationshipType, Topic } from '@/domain';
import { bendFor } from './geometry';
import type { RelationshipEdge } from './types';

export const topicColor = (concept: Concept, topics: ReadonlyMap<Id, Topic>) =>
  topics.get(concept.topicIds[0] ?? '')?.color ?? 'gray';

interface BuildEdgesOptions {
  relationships: Iterable<Relationship>;
  types: ReadonlyMap<Id, RelationshipType>;
  /** Maps a concept to its node on this canvas; undefined when it is not shown. */
  nodeIdOf: (conceptId: Id) => string | undefined;
  isHidden?: (relationship: Relationship) => boolean;
  isDimmed?: (relationship: Relationship) => boolean;
  /** Concepts whose connections are emphasized. */
  activeIds: ReadonlySet<Id>;
  labels: 'auto' | 'always';
}

/** The connections between the visible concepts. */
export function buildEdges({
  relationships,
  types,
  nodeIdOf,
  isHidden,
  isDimmed,
  activeIds,
  labels,
}: BuildEdgesOptions): RelationshipEdge[] {
  const visible: { relationship: Relationship; source: string; target: string }[] = [];
  const pairs = new Map<string, number>();
  const pairOf = (relationship: Relationship) =>
    [relationship.sourceId, relationship.targetId].toSorted().join(' ');
  for (const relationship of relationships) {
    const source = nodeIdOf(relationship.sourceId);
    const target = nodeIdOf(relationship.targetId);
    if (!source || !target || isHidden?.(relationship)) continue;
    visible.push({ relationship, source, target });
    const pair = pairOf(relationship);
    pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
  }
  const used = new Map<string, number>();
  return visible.map(({ relationship, source, target }) => {
    const type = types.get(relationship.typeId);
    const pair = pairOf(relationship);
    const index = used.get(pair) ?? 0;
    used.set(pair, index + 1);
    // The bend is relative to the drawing direction, so mirror it for opposite connections.
    const mirrored = relationship.sourceId > relationship.targetId ? -1 : 1;
    return {
      id: relationship.id,
      type: 'relationship',
      source,
      target,
      data: {
        label: relationship.label || (type?.name ?? 'related to'),
        color: type?.color ?? 'gray',
        line: type?.line ?? 'solid',
        directed: relationship.directed,
        bend: bendFor(index, pairs.get(pair) ?? 1) * mirrored,
        dimmed: isDimmed?.(relationship) ?? false,
        active: activeIds.has(relationship.sourceId) || activeIds.has(relationship.targetId),
        showLabel: labels === 'always' || relationship.label !== '',
      },
    };
  });
}

/** How many connected, not archived concepts are missing from the canvas. */
export function countHiddenNeighbors(
  adjacency: Adjacency,
  concepts: ReadonlyMap<Id, Concept>,
  conceptId: Id,
  isShown: (conceptId: Id) => boolean,
): number {
  const hidden = new Set<Id>();
  for (const { otherId } of adjacency.get(conceptId) ?? []) {
    if (!isShown(otherId) && concepts.get(otherId)?.archivedAt === null) hidden.add(otherId);
  }
  return hidden.size;
}

/** Keeps the previous object for everything that did not change, so only real changes render. */
export function reuseUnchanged<T extends { id: string }>(
  next: readonly T[],
  previous: readonly T[],
  isSame: (a: T, b: T) => boolean,
): T[] {
  const byId = new Map(previous.map((item) => [item.id, item]));
  let changed = next.length !== previous.length;
  const result = next.map((item, index) => {
    const old = byId.get(item.id);
    const kept = old && isSame(old, item) ? old : item;
    if (kept !== previous[index]) changed = true;
    return kept;
  });
  return changed ? result : (previous as T[]);
}

export const shallowEqual = (a: object, b: object): boolean => {
  const keys = Object.keys(a) as (keyof typeof a)[];
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
};

export const isSameEdge = (a: RelationshipEdge, b: RelationshipEdge): boolean =>
  a.source === b.source &&
  a.target === b.target &&
  a.selected === b.selected &&
  shallowEqual(a.data ?? {}, b.data ?? {});
