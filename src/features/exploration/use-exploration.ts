import { useEffect, useMemo, useState } from 'react';
import { selectAdjacency, useEntities } from '@/data';
import {
  connectionsAmong,
  exploreFrom,
  hiddenNeighbors,
  ownLabels,
  type Direction,
  type Id,
  type OwnLabel,
  type Relationship,
  type TraversalOptions,
} from '@/domain';
import { fitWords } from '@/features/drawings';
import type { ArrowEdge } from '@/features/graph-canvas';
import { spread } from '@/shared/lib/spread-arrows';
import { usePreferences } from '@/shared/preferences';
import type { ExploredNode } from './ExploredConcept';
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
  labels: readonly string[];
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
  labels: chosenLabels,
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
    () => ({
      direction,
      typeIds,
      labels: chosenLabels,
      isVisible: (id) => concepts.get(id)?.archivedAt === null,
    }),
    [direction, typeIds, chosenLabels, concepts],
  );

  const request = useMemo(
    () => ({
      centerId,
      depth,
      expandedIds,
      hiddenIds: new Set(hiddenIds),
      limit: MAX_CONCEPTS,
      ...traversal,
    }),
    [centerId, depth, expandedIds, hiddenIds, traversal],
  );
  const found = useMemo(() => {
    const { distances, total } = exploreFrom(adjacency, request);
    const { typeIds: kinds, labels: own } = request;
    const relationships = connectionsAmong(adjacency, distances, { typeIds: kinds, labels: own });
    return { distances, total, relationships };
  }, [adjacency, request]);

  /** The labels in this picture as it is without a filter for kinds. There can be hundreds elsewhere. */
  const findLabels = (): OwnLabel[] => {
    const all = exploreFrom(adjacency, { ...request, typeIds: [], labels: [] });
    return ownLabels(connectionsAmong(adjacency, all.distances));
  };

  const placement = useMemo(
    () =>
      placeConcepts(
        [...found.distances].map(([id, distance]) => ({
          id,
          distance,
          title: concepts.get(id)?.title || 'Untitled',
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
      [...placement].flatMap(([id, box]): ExploredNode[] => {
        const concept = concepts.get(id);
        if (!concept) return [];
        const { x, y, width } = box;
        // It can have been renamed since it got its place.
        const words = fitWords(concept.title || 'Untitled', width, 'rounded');
        return [
          {
            id,
            type: 'concept',
            position: { x, y },
            width,
            height: Math.max(box.height, words.height),
            connectable: false,
            data: {
              words: words.lines.join('\n'),
              color: topics.get(concept.topicIds[0] ?? '')?.color ?? 'gray',
              isDimmed: topicId !== null && !concept.topicIds.includes(topicId),
              isCenter: id === centerId,
              more: hiddenNeighbors(adjacency, id, (other) => placement.has(other), traversal).size,
            },
          },
        ];
      }),
    [adjacency, centerId, concepts, placement, topicId, topics, traversal],
  );

  const edges = useMemo((): ArrowEdge[] => {
    const isDimmed = (id: Id) => topicId !== null && !concepts.get(id)?.topicIds.includes(topicId);
    const isLarge = found.distances.size > LARGE_GRAPH;
    /** In large pictures, lines that do not lead away from the center only add noise. */
    const isSideways = ({ sourceId, targetId }: Relationship) =>
      isLarge && found.distances.get(sourceId) === found.distances.get(targetId);
    const activeIds = selectedIds.size > 0 ? selectedIds : new Set([centerId]);
    return spread(
      found.relationships
        .filter(({ sourceId, targetId }) => placement.has(sourceId) && placement.has(targetId))
        .map((line) => ({ line, from: line.sourceId, to: line.targetId })),
    ).map(({ line, from, to, bend }) => {
      const kind = types.get(line.typeId);
      return {
        ...{ id: line.id, type: 'arrow', source: from, target: to },
        data: {
          words: line.label || (kind?.name ?? 'related to'),
          color: kind?.color ?? 'gray',
          isDrawn: false,
          isDirected: line.directed,
          note: line.note,
          bend,
          isActive: activeIds.has(from) || activeIds.has(to),
          showsWords: labels === 'always' || line.label !== '',
          isDimmed: isDimmed(from) || isDimmed(to) || isSideways(line),
        },
      };
    });
  }, [centerId, concepts, found, labels, placement, selectedIds, topicId, types]);

  return { nodes, edges, total: found.total, state, setState, findLabels };
}
