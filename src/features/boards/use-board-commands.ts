import { useReactFlow, type Viewport } from '@xyflow/react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { boardScope, selectAdjacency, selectNodesByBoard, useEntities } from '@/data';
import {
  copyConcepts,
  DEFAULT_NODE_SIZE,
  findFreeCenter,
  forceLayout,
  hiddenNeighbors,
  pasteConcepts,
  suggestNodeSize,
  withRoomForLines,
  type Board,
  type BoardNode,
  type CopiedConcepts,
  type Id,
} from '@/domain';
import {
  centerOf,
  FIT_VIEW,
  layeredLayout,
  revealBoxes,
  type ConceptNode,
  type RelationshipEdge,
} from '@/features/graph-canvas';
import {
  openBoardPicker,
  openConnectionPicker,
  openNewQuestionFor,
  showConceptTab,
} from '@/features/knowledge';
import { routes, usePeek } from '@/navigation';
import { createNodeActions } from './board-actions';
import type { BoardCommands } from './board-menus';
import { ALL, MAX_SUGGESTIONS, type BoardView, type Suggestion } from './board-view';
import { tellAboutPasted } from './copied-concepts';

export interface AddRequest {
  /** Center of the new node on the canvas. */
  center: { x: number; y: number };
  /** The user has not pointed at this place, so the node goes next to what is there already. */
  avoidsOthers?: boolean;
  connectFrom?: Id;
}

const NONE: readonly BoardNode[] = [];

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
  const storedNodes = () => {
    const state = useEntities.getState();
    // As high as they are drawn, or others would be placed on their last lines.
    return (selectNodesByBoard(state).get(board.id) ?? NONE).map((node) =>
      withRoomForLines(node, state.concepts.get(node.conceptId)?.title ?? ''),
    );
  };
  /** Without those that "Hide others" hides: nobody can see what a command would do to them. */
  const drawnNodes = () => storedNodes().filter(({ id }) => flow.getNode(id) !== undefined);
  const isShown = (conceptId: Id) =>
    storedNodes().some((node) => node.conceptId === conceptId) ||
    suggestions.some((suggestion) => suggestion.conceptId === conceptId);
  const missingNeighbors = (conceptId: Id) => {
    const state = useEntities.getState();
    return hiddenNeighbors(selectAdjacency(state), conceptId, isShown, {
      isVisible: (id) => state.concepts.get(id)?.archivedAt === null,
    });
  };
  const elementOf = (conceptId: Id) =>
    document.querySelector(`[data-testid="node-${conceptId}"]`) ?? document.body;

  const enter = (nextView: BoardView, nextSuggestions: readonly Suggestion[]) => {
    if (view.kind === 'all' && suggestions.length === 0) setReturnTo(flow.getViewport());
    setView(nextView);
    setSuggestions(nextSuggestions);
  };

  const storedTitle = (conceptId: Id) => useEntities.getState().concepts.get(conceptId)?.title;
  const freeCenter = (wanted: { x: number; y: number }, size: { width: number; height: number }) =>
    findFreeCenter([...storedNodes(), ...suggestions], wanted, size);
  /** Free positions next to a concept for others that are connected to it. */
  const placeAround = (from: Id, conceptIds: readonly Id[], titleOf = storedTitle) => {
    const existing = [...storedNodes(), ...suggestions];
    const layout = forceLayout(
      [
        ...existing.map((node) => ({
          ...node,
          id: node.conceptId,
          ...centerOf(node),
          fixed: true,
        })),
        ...conceptIds.map((id) => ({ id, ...suggestNodeSize(titleOf(id) ?? '') })),
      ],
      conceptIds.map((id) => ({ source: from, target: id })),
      140,
    );
    return conceptIds.map((conceptId) => ({ conceptId, from, ...layout.get(conceptId)! }));
  };

  /** As they stand here. Null without any. */
  const copy = (nodeIds: readonly Id[]): CopiedConcepts | null => {
    const { boards, boardNodes } = useEntities.getState();
    const nodes = nodeIds.flatMap((id) => boardNodes.get(id) ?? []);
    return nodes.length > 0 ? copyConcepts(boards.get(board.id) ?? board, nodes) : null;
  };

  /** The side panel makes the canvas narrower, and must not cover the concept that it is about. */
  const keepInView = (conceptId: Id) => {
    const node = storedNodes().find((candidate) => candidate.conceptId === conceptId);
    if (node) requestAnimationFrame(() => revealBoxes(flow, [node]));
  };

  const commands: BoardCommands = {
    open: (id) => {
      peek.open({ type: 'concept', id });
      keepInView(id);
    },
    openQuestions: (id) => {
      showConceptTab('questions');
      peek.open({ type: 'concept', id });
    },
    addQuestion: (conceptId) =>
      openNewQuestionFor(conceptId, elementOf(conceptId), (id) =>
        peek.open({ type: 'question', id }),
      ),
    rename: setRenamingId,
    connect: (conceptId) => {
      let added: Id | null = null;
      openConnectionPicker(elementOf(conceptId), {
        conceptId,
        scope: boardScope(board.id),
        // Make the new connection visible by placing the other concept next to this one.
        alongWith: (tx, otherId) => {
          if (isShown(otherId)) return;
          const titleOf = (id: Id) => tx.get('concepts', id)?.title;
          const [spot] = placeAround(conceptId, [otherId], titleOf);
          if (spot) added = actions.placeWithin(tx, { conceptId: otherId, center: centerOf(spot) });
        },
        onConnected: () => added && select([added]),
      });
    },
    focus: (conceptIds, hops, hideOthers = false) =>
      enter({ kind: 'focus', conceptIds, hops, hideOthers }, suggestions),
    explore: (conceptId) => void navigate(routes.explore(conceptId, { fromBoardId: board.id })),
    expand: (conceptId) => {
      const adjacency = selectAdjacency(useEntities.getState());
      const onBoard = new Set(storedNodes().map((node) => node.conceptId));
      const relevance = (id: Id) =>
        (adjacency.get(id) ?? []).filter(({ otherId }) => onBoard.has(otherId)).length;
      const candidates = [...missingNeighbors(conceptId)]
        .toSorted((a, b) => relevance(b) - relevance(a))
        .slice(0, MAX_SUGGESTIONS);
      if (candidates.length === 0) return;
      const added = placeAround(conceptId, candidates);
      enter(view, [...suggestions, ...added]);
      const origin = [...storedNodes(), ...suggestions].find(
        (node) => node.conceptId === conceptId,
      );
      revealBoxes(flow, origin ? [origin, ...added] : added);
    },
    collapse: (conceptId) =>
      setSuggestions(suggestions.filter((suggestion) => suggestion.from !== conceptId)),
    isExpanded: (conceptId) => suggestions.some((suggestion) => suggestion.from === conceptId),
    countHidden: (conceptId) => missingNeighbors(conceptId).size,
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
    copyToBoard: (nodeIds) => {
      const copied = copy(nodeIds);
      if (!copied) return;
      const conceptIds = copied.nodes.map(({ conceptId }) => conceptId);
      openBoardPicker(elementOf(conceptIds[0]!), conceptIds, {
        except: board.id,
        place: (tx, boardId) => void pasteConcepts(tx, boardId, copied),
      });
    },
    remove: actions.remove,
    addConceptAt: (client) => setAdding({ center: flow.screenToFlowPosition(client) }),
    addConceptNear: (client) => {
      const wanted = flow.screenToFlowPosition(client);
      setAdding({ center: freeCenter(wanted, DEFAULT_NODE_SIZE), avoidsOthers: true });
    },
    selectAll: () => select(drawnNodes().map((node) => node.id)),
    showUnconnected: () => enter({ kind: 'unconnected', hideOthers: false }, suggestions),
    fit: () => void flow.fitView(FIT_VIEW),
  };

  const arrange = async (kind: 'layered' | 'organic', nodeIds?: readonly Id[]) => {
    const targets = drawnNodes().filter((node) => !nodeIds || nodeIds.includes(node.id));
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
    copy,
    /** Places what was copied around this point of the window, and selects it. */
    paste: (copied: CopiedConcepts, client: { x: number; y: number }) => {
      const pasted = actions.paste(copied, flow.screenToFlowPosition(client), suggestions);
      const nodeIds = [...pasted.placed, ...pasted.present];
      const conceptIds = new Set(copied.nodes.map(({ conceptId }) => conceptId));
      setSuggestions(suggestions.filter(({ conceptId }) => !conceptIds.has(conceptId)));
      // Otherwise they could be hidden, and the user would paste them again.
      if (view.kind !== 'all') setView(ALL);
      select(nodeIds);
      revealBoxes(
        flow,
        storedNodes().filter(({ id }) => nodeIds.includes(id)),
      );
      tellAboutPasted(pasted);
    },
    /** Where a new concept goes that was asked for with `center`. Its size depends on its title. */
    centerFor: ({ center, avoidsOthers }: AddRequest, title: string) =>
      avoidsOthers ? freeCenter(center, suggestNodeSize(title)) : center,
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
