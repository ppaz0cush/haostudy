import { useMemo } from 'react';
import { selectAdjacency, selectFramesByBoard, selectNodesByBoard, useEntities } from '@/data';
import {
  buildAdjacency,
  frameOf,
  hiddenNeighbors,
  neighborhood,
  withRoomForLines,
  type Board,
  type BoardFrame,
  type BoardNode,
  type Id,
  type Relationship,
} from '@/domain';
import {
  buildEdges,
  topicColor,
  isConceptNode,
  type CanvasNode,
  type FrameNode,
  type RelationshipEdge,
} from '@/features/graph-canvas';
import { usePreferences } from '@/shared/preferences';
import type { BoardView, Suggestion } from './board-view';

const NONE: readonly BoardNode[] = [];
const NO_FRAMES: readonly BoardFrame[] = [];

interface BoardGraph {
  /** Frames first, because React Flow needs them before what is in them, and larger ones before smaller ones. */
  nodes: CanvasNode[];
  edges: RelationshipEdge[];
  /** Concepts of the current view; all of them when nothing is in focus. */
  shownCount: number;
}

/** Turns stored data and the temporary view into what the canvas draws. */
export function useBoardGraph(
  board: Board,
  view: BoardView,
  suggestions: readonly Suggestion[],
  selectedConceptIds: ReadonlySet<Id>,
  /** While a selection is drawn, frames are left out: it would touch them as soon as it begins in one. */
  isSelecting: boolean,
): BoardGraph {
  const boardNodes = useEntities(selectNodesByBoard).get(board.id) ?? NONE;
  const boardFrames = useEntities(selectFramesByBoard).get(board.id) ?? NO_FRAMES;
  const adjacency = useEntities(selectAdjacency);
  const concepts = useEntities((state) => state.concepts);
  const topics = useEntities((state) => state.topics);
  const relationships = useEntities((state) => state.relationships);
  const types = useEntities((state) => state.relationshipTypes);
  const labels = usePreferences((state) => state.boardLabels);

  const base = useMemo(() => {
    const nodeIds = new Map<Id, string>();
    for (const node of boardNodes) nodeIds.set(node.conceptId, node.id);
    for (const { conceptId } of suggestions) {
      if (!nodeIds.has(conceptId)) nodeIds.set(conceptId, suggestionNodeId(conceptId));
    }
    const hidden = new Set(board.hiddenRelationshipIds);
    const visible: Relationship[] = [];
    for (const relationship of relationships.values()) {
      if (
        nodeIds.has(relationship.sourceId) &&
        nodeIds.has(relationship.targetId) &&
        !hidden.has(relationship.id)
      ) {
        visible.push(relationship);
      }
    }
    return { nodeIds, visible };
  }, [boardNodes, suggestions, board.hiddenRelationshipIds, relationships]);

  const inView = useMemo(() => {
    if (view.kind === 'all') return null;
    const local = buildAdjacency(base.visible);
    return view.kind === 'focus'
      ? new Set(neighborhood(local, view.conceptIds, view.hops).keys())
      : new Set(boardNodes.map((node) => node.conceptId).filter((id) => !local.has(id)));
  }, [view, base, boardNodes]);

  return useMemo(() => {
    const isOutside = (conceptId: Id) => inView !== null && !inView.has(conceptId);
    const hideOthers = view.kind !== 'all' && view.hideOthers;
    const focusIds = new Set(view.kind === 'focus' ? view.conceptIds : []);
    const onlySelected = selectedConceptIds.size === 1;

    const framesById = new Map(boardFrames.map((frame) => [frame.id, frame]));
    const framesInView = new Set<Id>();
    for (const node of boardNodes) {
      const frame = isOutside(node.conceptId) ? null : frameOf(node, framesById);
      if (frame) framesInView.add(frame.id);
    }
    const isFrameOutside = ({ id }: BoardFrame) => inView !== null && !framesInView.has(id);
    const frames = boardFrames
      .filter((frame) => !hideOthers || !isFrameOutside(frame))
      .toSorted((a, b) => b.width * b.height - a.width * a.height)
      .map((frame): FrameNode => ({
        id: frame.id,
        type: 'frame',
        position: { x: frame.x, y: frame.y },
        width: frame.width,
        height: frame.height,
        dragHandle: '.frame-handle',
        connectable: false,
        selectable: !isSelecting,
        data: { title: frame.title, color: frame.color, dimmed: isFrameOutside(frame) },
      }));

    const nodes: CanvasNode[] = [...frames];
    const add = (
      id: string,
      conceptId: Id,
      box: Pick<BoardNode, 'x' | 'y' | 'width' | 'height'>,
      style: Pick<BoardNode, 'shape' | 'color'> | null,
      frame: BoardFrame | null = null,
    ) => {
      const concept = concepts.get(conceptId);
      if (!concept || (hideOthers && isOutside(conceptId))) return;
      const { x, y, width, height } = withRoomForLines(box, concept.title);
      nodes.push({
        id,
        type: 'concept',
        ...(frame && { parentId: frame.id }),
        position: { x: x - (frame?.x ?? 0), y: y - (frame?.y ?? 0) },
        width,
        height,
        connectable: style !== null,
        data: {
          conceptId,
          title: concept.title,
          color: style?.color ?? topicColor(concept, topics),
          shape: style?.shape ?? 'rounded',
          hasDocument: concept.documentId !== null,
          dimmed: isOutside(conceptId),
          isFocus: focusIds.has(conceptId),
          suggested: style === null,
          more:
            onlySelected && style && selectedConceptIds.has(conceptId)
              ? hiddenNeighbors(adjacency, conceptId, (other) => base.nodeIds.has(other), {
                  isVisible: (other) => concepts.get(other)?.archivedAt === null,
                }).size
              : null,
        },
      });
    };
    const onBoard = new Set<Id>();
    for (const node of boardNodes) {
      onBoard.add(node.conceptId);
      add(node.id, node.conceptId, node, node, frameOf(node, framesById));
    }
    for (const suggestion of suggestions) {
      if (!onBoard.has(suggestion.conceptId)) {
        add(suggestionNodeId(suggestion.conceptId), suggestion.conceptId, suggestion, null);
      }
    }

    const drawn = new Set(nodes.filter(isConceptNode).map((node) => node.data.conceptId));
    const edges = buildEdges({
      relationships: base.visible,
      types,
      nodeIdOf: (conceptId) => (drawn.has(conceptId) ? base.nodeIds.get(conceptId) : undefined),
      isDimmed: ({ sourceId, targetId }) => isOutside(sourceId) || isOutside(targetId),
      activeIds: selectedConceptIds,
      labels,
    });
    return { nodes, edges, shownCount: inView ? inView.size : boardNodes.length };
  }, [
    adjacency,
    base,
    boardFrames,
    boardNodes,
    concepts,
    inView,
    isSelecting,
    labels,
    selectedConceptIds,
    suggestions,
    topics,
    types,
    view,
  ]);
}

const SUGGESTION_PREFIX = 'suggested:';
const suggestionNodeId = (conceptId: Id): string => SUGGESTION_PREFIX + conceptId;
export const isSuggestionNode = (nodeId: string): boolean => nodeId.startsWith(SUGGESTION_PREFIX);
