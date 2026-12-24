import { useReactFlow, type Viewport } from '@xyflow/react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { selectAdjacency, selectNodesByBoard, useEntities } from '@/data';
import { forceLayout, suggestNodeSize, type Board, type BoardNode, type Id } from '@/domain';
import {
  countHiddenNeighbors,
  FIT_VIEW,
  layeredLayout,
  type ConceptNode,
  type RelationshipEdge,
} from '@/features/graph-canvas';
import { openConnectionPicker, openNewQuestionFor, showConceptTab } from '@/features/knowledge';
import { routes, usePeek } from '@/navigation';
import { createNodeActions } from './board-actions';
import type { BoardCommands } from './board-menus';
import { ALL, MAX_SUGGESTIONS, type BoardView, type Suggestion } from './board-view';

export interface AddRequest {
  /** Center of the new node on the canvas. */
  center: { x: number; y: number };
  connectFrom?: Id;
}

const NONE: readonly BoardNode[] = [];

const centerOf = (node: { x: number; y: number; width: number; height: number }) => ({
  x: node.x + node.width / 2,
  y: node.y + node.height / 2,
});

interface CommandOptions {
  board: Board;
  view: BoardView;
  setView: (view: BoardView) => void;
  suggestions: readonly Suggestion[];
  setSuggestions: (suggestions: readonly Suggestion[]) => void;
  select: (nodeIds: readonly Id[]) => void;
  setRenamingId: (nodeId: Id | null) => void;
  setAdding: (request: AddRequest | null) => void;
}

/** Everything that can be done on a board, used by menus, shortcuts, toolbar and gestures. */
export function useBoardCommands({
  board,
  view,
  setView,
  suggestions,
  setSuggestions,
  select,
  setRenamingId,
  setAdding,
}: CommandOptions) {
  const flow = useReactFlow<ConceptNode, RelationshipEdge>();
  const navigate = useNavigate();
  const peek = usePeek();
  /** The viewport to return to when a temporary view ends. */
  const [returnTo, setReturnTo] = useState<Viewport | null>(null);
  const actions = createNodeActions(board.id);

  // Read on demand: commands run in event handlers and must see the current data.
  const storedNodes = () => selectNodesByBoard(useEntities.getState()).get(board.id) ?? NONE;
  const isShown = (conceptId: Id) =>
    storedNodes().some((node) => node.conceptId === conceptId) ||
    suggestions.some((suggestion) => suggestion.conceptId === conceptId);
  const elementOf = (conceptId: Id) =>
    document.querySelector(`[data-testid="node-${conceptId}"]`) ?? document.body;

  const enter = (nextView: BoardView, nextSuggestions: readonly Suggestion[]) => {
    if (view.kind === 'all' && suggestions.length === 0) setReturnTo(flow.getViewport());
    setView(nextView);
    setSuggestions(nextSuggestions);
  };

  /** Free positions next to a concept for others that are connected to it. */
  const placeAround = (from: Id, conceptIds: readonly Id[]) => {
    const { concepts } = useEntities.getState();
    const existing = [...storedNodes(), ...suggestions];
    const layout = forceLayout(
      [
        ...existing.map((node) => ({
          ...node,
          id: node.conceptId,
          ...centerOf(node),
          fixed: true,
        })),
        ...conceptIds.map((id) => ({ id, ...suggestNodeSize(concepts.get(id)?.title ?? '') })),
      ],
      conceptIds.map((id) => ({ source: from, target: id })),
      140,
    );
    return conceptIds.map((conceptId) => ({ conceptId, from, ...layout.get(conceptId)! }));
  };

  const revealBoxes = (
    boxes: readonly { x: number; y: number; width: number; height: number }[],
  ) => {
    const left = Math.min(...boxes.map((box) => box.x));
    const top = Math.min(...boxes.map((box) => box.y));
    const right = Math.max(...boxes.map((box) => box.x + box.width));
    const bottom = Math.max(...boxes.map((box) => box.y + box.height));
    const pane = document.querySelector('.react-flow')?.getBoundingClientRect();
    if (!pane) return;
    const from = flow.flowToScreenPosition({ x: left, y: top });
    const to = flow.flowToScreenPosition({ x: right, y: bottom });
    const visible =
      from.x >= pane.left && from.y >= pane.top && to.x <= pane.right && to.y <= pane.bottom;
    if (visible) return;
    const bounds = { x: left, y: top, width: right - left, height: bottom - top };
    // Never zoom in: only make room for what was added.
    const zoom = flow.getZoom();
    const fits = bounds.width * zoom < pane.width - 80 && bounds.height * zoom < pane.height - 80;
    if (fits) {
      void flow.setCenter(left + bounds.width / 2, top + bounds.height / 2, {
        zoom,
        duration: 220,
      });
    } else {
      void flow.fitBounds(bounds, { padding: 0.12, duration: 220 });
    }
  };

  const commands: BoardCommands = {
    open: (id) => peek.open({ type: 'concept', id }),
    openQuestions: (id) => {
      showConceptTab('questions');
      peek.open({ type: 'concept', id });
    },
    addQuestion: (conceptId) => {
      const concept = useEntities.getState().concepts.get(conceptId);
      if (concept) {
        openNewQuestionFor(concept, elementOf(conceptId), (id) =>
          peek.open({ type: 'question', id }),
        );
      }
    },
    rename: setRenamingId,
    connect: (conceptId) =>
      openConnectionPicker(elementOf(conceptId), {
        conceptId,
        onConnected: (otherId) => {
          // Make the new connection visible by placing the other concept next to this one.
          if (isShown(otherId)) return;
          const [spot] = placeAround(conceptId, [otherId]);
          if (spot) select(actions.place([{ conceptId: otherId, center: centerOf(spot) }]));
        },
      }),
    focus: (conceptIds, hops, hideOthers = false) =>
      enter({ kind: 'focus', conceptIds, hops, hideOthers }, suggestions),
    explore: (conceptId) => void navigate(routes.explore(conceptId, { fromBoardId: board.id })),
    expand: (conceptId) => {
      const state = useEntities.getState();
      const adjacency = selectAdjacency(state);
      const onBoard = new Set(storedNodes().map((node) => node.conceptId));
      const relevance = (id: Id) =>
        (adjacency.get(id) ?? []).filter(({ otherId }) => onBoard.has(otherId)).length;
      const candidates = [
        ...new Set((adjacency.get(conceptId) ?? []).map(({ otherId }) => otherId)),
      ]
        .filter((id) => !isShown(id) && state.concepts.get(id)?.archivedAt === null)
        .toSorted((a, b) => relevance(b) - relevance(a))
        .slice(0, MAX_SUGGESTIONS);
      if (candidates.length === 0) return;
      const added = placeAround(conceptId, candidates);
      enter(view, [...suggestions, ...added]);
      const origin = [...storedNodes(), ...suggestions].find(
        (node) => node.conceptId === conceptId,
      );
      revealBoxes(origin ? [origin, ...added] : added);
    },
    collapse: (conceptId) =>
      setSuggestions(suggestions.filter((suggestion) => suggestion.from !== conceptId)),
    isExpanded: (conceptId) => suggestions.some((suggestion) => suggestion.from === conceptId),
    hiddenNeighbors: (conceptId) => {
      const state = useEntities.getState();
      return countHiddenNeighbors(selectAdjacency(state), state.concepts, conceptId, isShown);
    },
    keepSuggestions: (conceptIds) => {
      const kept = suggestions.filter(({ conceptId }) => conceptIds.includes(conceptId));
      select(
        actions.place(kept.map((item) => ({ conceptId: item.conceptId, center: centerOf(item) }))),
      );
      setSuggestions(suggestions.filter((item) => !kept.includes(item)));
    },
    dismissSuggestions: (conceptIds) =>
      setSuggestions(suggestions.filter(({ conceptId }) => !conceptIds.includes(conceptId))),
    restyle: (nodeIds, style) =>
      actions.update(
        nodeIds.map((id) => ({ id, ...style })),
        'Change appearance',
      ),
    arrange: (kind, nodeIds) => void arrange(kind, nodeIds),
    remove: actions.remove,
    addConceptAt: (client) => setAdding({ center: flow.screenToFlowPosition(client) }),
    selectAll: () => select(storedNodes().map((node) => node.id)),
    showUnconnected: () => enter({ kind: 'unconnected', hideOthers: false }, suggestions),
    fit: () => void flow.fitView(FIT_VIEW),
  };

  const arrange = async (kind: 'layered' | 'organic', nodeIds?: readonly Id[]) => {
    const targets = storedNodes().filter((node) => !nodeIds || nodeIds.includes(node.id));
    if (targets.length < 2) return;
    const ids = new Set(targets.map((node) => node.id));
    const links = flow
      .getEdges()
      .filter((edge) => ids.has(edge.source) && ids.has(edge.target))
      .map(({ source, target }) => ({ source, target }));
    const boxes = targets.map(({ id, width, height }) => ({ id, width, height }));
    const layout =
      kind === 'layered' ? await layeredLayout(boxes, links) : forceLayout(boxes, links);
    // Keep the arranged part where it was: align the old and new top left corners.
    const positions = [...layout.values()];
    const offsetX =
      Math.min(...targets.map((node) => node.x)) - Math.min(...positions.map(({ x }) => x));
    const offsetY =
      Math.min(...targets.map((node) => node.y)) - Math.min(...positions.map(({ y }) => y));
    actions.update(
      targets.map(({ id }) => {
        const { x, y } = layout.get(id)!;
        return { id, x: Math.round(x + offsetX), y: Math.round(y + offsetY) };
      }),
      'Arrange concepts',
    );
    if (!nodeIds) setTimeout(() => void flow.fitView(FIT_VIEW));
  };

  return {
    ...commands,
    actions,
    /** Ends every temporary view and restores what was visible before. */
    clearView: () => {
      setView(ALL);
      setSuggestions([]);
      if (returnTo) void flow.setViewport(returnTo, { duration: 200 });
      setReturnTo(null);
    },
    /** Asks for a concept that will be connected to an existing one. */
    addConnected: (conceptId: Id) => {
      const [spot] = placeAround(conceptId, [conceptId + '+new']);
      if (spot) setAdding({ center: centerOf(spot), connectFrom: conceptId });
    },
    reveal: (nodeId: Id) => {
      const node = flow.getNode(nodeId);
      if (!node) return;
      const box = {
        x: node.position.x,
        y: node.position.y,
        width: node.width ?? 0,
        height: node.height ?? 0,
      };
      const { x, y } = centerOf(box);
      select([nodeId]);
      void flow.setCenter(x, y, { zoom: Math.max(0.9, flow.getZoom()), duration: 260 });
    },
  };
}
