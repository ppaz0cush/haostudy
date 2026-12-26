import { useEffect, useMemo, useState } from 'react';
import { selectAdjacency, useEntities } from '@/data';
import {
  connectionsAmong,
  exploreFrom,
  hiddenNeighbors,
  ownLabels,
  withRoomForLines,
  type Direction,
  type Id,
  type OwnLabel,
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
import { questionNode, type ExplorationCenter } from './exploration-center';
import { explorationMemory } from './exploration-memory';
import { placeConcepts } from './place-concepts';

/** More concepts at once cannot be read anyway. */
const MAX_CONCEPTS = 120;
const LARGE_GRAPH = 40;

const ATTACHED_PREFIX = 'about:';
/** Lines from a question to its concepts are not connections between concepts. */
export const isConnection = (edgeId: string): boolean => !edgeId.startsWith(ATTACHED_PREFIX);

interface ExplorationQuery {
  center: ExplorationCenter;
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
  center,
  depth,
  direction,
  typeIds,
  labels: chosenLabels,
  topicId,
  selectedIds,
}: ExplorationQuery) {
  const { id: centerId, attachedIds } = center;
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
      attachedIds,
      depth,
      expandedIds,
      hiddenIds: new Set(hiddenIds),
      limit: MAX_CONCEPTS,
      ...traversal,
    }),
    [attachedIds, centerId, depth, expandedIds, hiddenIds, traversal],
  );
  const found = useMemo(() => {
    const { distances, total } = exploreFrom(adjacency, request);
    const { typeIds: kinds, labels: own } = request;
    const relationships = connectionsAmong(adjacency, distances, { typeIds: kinds, labels: own });
    const attached = (attachedIds ?? []).filter((id) => distances.has(id));
    return { distances, total, relationships, attached };
  }, [adjacency, attachedIds, request]);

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
          title: concepts.get(id)?.title ?? '',
          size: id === centerId ? center.size : undefined,
        })),
        [
          ...found.relationships.map(({ sourceId, targetId }) => ({
            source: sourceId,
            target: targetId,
          })),
          ...found.attached.map((id) => ({ source: centerId, target: id })),
        ],
        state.placement,
      ),
    [found, concepts, state.placement, center.size, centerId],
  );
  if (placement !== state.placement) setState({ ...state, placement });

  const nodes = useMemo(
    () =>
      [...placement].flatMap(([id, box]): ConceptNode[] => {
        if (id === centerId && center.type === 'question') {
          const height = Math.max(box.height, center.size?.height ?? 0);
          return [questionNode(center, { ...box, height })];
        }
        const concept = concepts.get(id);
        if (!concept) return [];
        const { x, y, width, height } = withRoomForLines(box, concept.title);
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
    [adjacency, center, centerId, concepts, placement, topicId, topics, traversal],
  );

  const edges = useMemo((): RelationshipEdge[] => {
    const isDimmed = (id: Id) => topicId !== null && !concepts.get(id)?.topicIds.includes(topicId);
    const isLarge = found.distances.size > LARGE_GRAPH;
    /** In large graphs, connections that do not lead away from the center only add noise. */
    const isSideways = ({ sourceId, targetId }: Relationship) =>
      isLarge && found.distances.get(sourceId) === found.distances.get(targetId);
    const activeIds = selectedIds.size > 0 ? selectedIds : new Set([centerId]);
    const lines = found.attached.map((id): RelationshipEdge => ({
      id: `${ATTACHED_PREFIX}${id}`,
      type: 'relationship',
      source: centerId,
      target: id,
      data: {
        label: '',
        color: 'gray',
        line: 'dashed',
        directed: false,
        bend: 0,
        dimmed: isDimmed(id),
        active: activeIds.has(centerId) || activeIds.has(id),
        showLabel: false,
      },
    }));
    const connections = buildEdges({
      relationships: found.relationships,
      types,
      nodeIdOf: (id) => (placement.has(id) ? id : undefined),
      isDimmed: (relationship) =>
        isDimmed(relationship.sourceId) ||
        isDimmed(relationship.targetId) ||
        isSideways(relationship),
      activeIds,
      labels,
    });
    return [...lines, ...connections];
  }, [centerId, concepts, found, labels, placement, selectedIds, topicId, types]);

  return { nodes, edges, total: found.total, state, setState, findLabels };
}
