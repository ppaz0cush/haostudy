import { useEffect, useMemo, useState } from 'react';
import { selectAdjacency, useEntities } from '@/data';
import {
  connectionsOf,
  exploreFrom,
  hiddenNeighbors,
  type Direction,
  type Id,
  type Relationship,
  type TraversalOptions,
} from '@/domain';
import {
  buildEdges,
  topicColor,
  type ConceptNode,
  type RelationshipEdge,
} from '@/features/graph-canvas';
import { usePreferences } from '@/shared/preferences';
import { explorationMemory } from './exploration-memory';
import { placeConcepts } from './place-concepts';

/** More concepts at once cannot be read anyway. */
const MAX_CONCEPTS = 120;
const LARGE_GRAPH = 40;

interface ExplorationQuery {
  centerId: Id;
  depth: number;
  direction: Direction;
  typeIds: readonly Id[];
  /** Concepts outside of this topic are dimmed. */
  topicId: Id | null;
  selectedIds: ReadonlySet<Id>;
}

/** Finds the surroundings of a concept, places them and turns them into nodes and edges. */
export function useExploration({
  centerId,
  depth,
  direction,
  typeIds,
  topicId,
  selectedIds,
}: ExplorationQuery) {
  const adjacency = useEntities(selectAdjacency);
  const concepts = useEntities((state) => state.concepts);
  const topics = useEntities((state) => state.topics);
  const types = useEntities((state) => state.relationshipTypes);
  const labels = usePreferences((preferences) => preferences.boardLabels);
  const [state, setState] = useState(() => explorationMemory.state(centerId));
  const { expandedIds, hiddenIds } = state;
  useEffect(() => explorationMemory.keepState(centerId, state), [centerId, state]);

  const traversal = useMemo<TraversalOptions>(
    () => ({ direction, typeIds, isVisible: (id) => concepts.get(id)?.archivedAt === null }),
    [direction, typeIds, concepts],
  );

  const found = useMemo(() => {
    const { distances, total } = exploreFrom(adjacency, {
      centerId,
      depth,
      expandedIds,
      hiddenIds: new Set(hiddenIds),
      limit: MAX_CONCEPTS,
      ...traversal,
    });
    const relationships: Relationship[] = [];
    for (const id of distances.keys()) {
      for (const { relationship, otherId } of connectionsOf(adjacency, id, { typeIds })) {
        if (relationship.sourceId === id && distances.has(otherId))
          relationships.push(relationship);
      }
    }
    return { distances, total, relationships };
  }, [adjacency, centerId, depth, expandedIds, hiddenIds, traversal, typeIds]);

  const placement = useMemo(
    () =>
      placeConcepts(
        [...found.distances].map(([id, distance]) => ({
          id,
          distance,
          title: concepts.get(id)?.title ?? '',
        })),
        found.relationships.map(({ sourceId, targetId }) => ({
          source: sourceId,
          target: targetId,
        })),
        state.placement,
      ),
    [found, concepts, state.placement],
  );
  if (placement !== state.placement) setState({ ...state, placement });

  const nodes = useMemo(
    () =>
      [...placement].flatMap(([id, { x, y, width, height }]): ConceptNode[] => {
        const concept = concepts.get(id);
        if (!concept) return [];
        return [
          {
            id,
            type: 'concept',
            position: { x, y },
            width,
            height,
            connectable: false,
            data: {
              conceptId: id,
              title: concept.title,
              color: topicColor(concept, topics),
              shape: 'rounded',
              hasDocument: concept.documentId !== null,
              dimmed: topicId !== null && !concept.topicIds.includes(topicId),
              isFocus: id === centerId,
              suggested: false,
              more: hiddenNeighbors(adjacency, id, (other) => placement.has(other), traversal).size,
            },
          },
        ];
      }),
    [adjacency, centerId, concepts, placement, topicId, topics, traversal],
  );

  const edges = useMemo((): RelationshipEdge[] => {
    const isDimmed = (id: Id) => topicId !== null && !concepts.get(id)?.topicIds.includes(topicId);
    const isLarge = found.distances.size > LARGE_GRAPH;
    /** In large graphs, connections that do not lead away from the center only add noise. */
    const isSideways = ({ sourceId, targetId }: Relationship) =>
      isLarge && found.distances.get(sourceId) === found.distances.get(targetId);
    return buildEdges({
      relationships: found.relationships,
      types,
      nodeIdOf: (id) => (placement.has(id) ? id : undefined),
      isDimmed: (relationship) =>
        isDimmed(relationship.sourceId) ||
        isDimmed(relationship.targetId) ||
        isSideways(relationship),
      activeIds: selectedIds.size > 0 ? selectedIds : new Set([centerId]),
      labels,
    });
  }, [centerId, concepts, found, labels, placement, selectedIds, topicId, types]);

  return { nodes, edges, total: found.total, state, setState };
}
