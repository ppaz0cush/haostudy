import { useReactFlow, type Viewport } from '@xyflow/react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  boardScope,
  selectAdjacency,
  selectFramesByBoard,
  selectNodesByBoard,
  useEntities,
} from '@/data';
import {
  copyConcepts,
  DEFAULT_FRAME_SIZE,
  DEFAULT_NODE_SIZE,
  findFreeCenter,
  forceLayout,
  frameAround,
  frameOf,
  grownFor,
  hiddenNeighbors,
  pasteConcepts,
  planArrangement,
  shiftBetween,
  suggestNodeSize,
  withRoomForLines,
  withTitle,
  type Arrangement,
  type Board,
  type BoardFrame,
  type BoardNode,
  type CopiedConcepts,
  type Id,
} from '@/domain';
import {
  centerOf,
  FIT_VIEW,
  layeredLayout,
  positionOf,
  revealBoxes,
  type CanvasNode,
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
const NO_FRAMES: readonly BoardFrame[] = [];

type ArrangedPart = ReturnType<typeof planArrangement>['inside'][number];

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
  const flow = useReactFlow<CanvasNode, RelationshipEdge>();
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
  const storedFrames = () => selectFramesByBoard(useEntities.getState()).get(board.id) ?? NO_FRAMES;
  const isDrawn = ({ id }: { id: Id }) => flow.getNode(id) !== undefined;
  /** Without those that "Hide others" hides: nobody can see what a command would do to them. */
  const drawnNodes = () => storedNodes().filter(isDrawn);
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

  const placeOf = (node: Pick<CanvasNode, 'position' | 'parentId'>) =>
    positionOf(node, (id) => flow.getNode(id));
  const drawFrame = (
    box: Pick<BoardFrame, 'x' | 'y' | 'width' | 'height'>,
    nodeIds: readonly Id[],
  ) => {
    const { x, y, width, height } = box;
    const frame = { x: Math.round(x), y: Math.round(y), width, height };
    const id = actions.addFrame(frame, nodeIds);
    if (!id) return;
    select([id]);
    setRenamingId(id);
    revealBoxes(flow, [withTitle(frame)]);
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
    arrange: (kind, ids) => void arrange(kind, ids),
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
    addFrame: (around) => {
      if ('x' in around) {
        drawFrame({ ...flow.screenToFlowPosition(around), ...DEFAULT_FRAME_SIZE }, []);
        return;
      }
      const nodes = storedNodes().filter(({ id }) => around.includes(id));
      if (nodes.length > 0) drawFrame(frameAround(nodes), around);
    },
    recolorFrames: (frameIds, color) =>
      actions.updateFrames(
        frameIds.map((id) => ({ id, color })),
        'Change background',
      ),
    putInFrame: (nodeIds, frameId) => {
      actions.putInFrame(nodeIds, frameId);
      revealBoxes(
        flow,
        storedNodes().filter(({ id }) => nodeIds.includes(id)),
      );
    },
    select,
    addConceptAt: (client) => setAdding({ center: flow.screenToFlowPosition(client) }),
    addConceptNear: (client) => {
      const wanted = flow.screenToFlowPosition(client);
      setAdding({ center: freeCenter(wanted, DEFAULT_NODE_SIZE), avoidsOthers: true });
    },
    selectAll: () =>
      select([...storedFrames().filter(isDrawn), ...drawnNodes()].map(({ id }) => id)),
    showUnconnected: () => enter({ kind: 'unconnected', hideOthers: false }, suggestions),
    fit: () => void flow.fitView(FIT_VIEW),
  };

  const arrange = async (kind: 'layered' | 'organic', ids?: readonly Id[]) => {
    const isWanted = ({ id }: { id: Id }) => !ids || ids.includes(id);
    const isHiding = view.kind !== 'all' && view.hideOthers;
    // While some concepts are hidden, frames stay: nobody would see what happens to the rest of them.
    const frames = isHiding ? [] : storedFrames().filter(isWanted);
    const { boardFrames } = useEntities.getState();
    const nodes = drawnNodes().map((node) => ({
      ...node,
      frameId: frameOf(node, boardFrames)?.id ?? null,
    }));
    const links = flow.getEdges().map(({ source, target }) => ({ source, target }));
    const layOut = async ({ boxes, links: own }: ArrangedPart) =>
      kind === 'layered' ? layeredLayout(boxes, own) : forceLayout(boxes, own);

    const moving = new Set<Id | null>(frames.map(({ id }) => id));
    const withFrames = nodes.filter((node) =>
      node.frameId === null ? isWanted(node) : moving.has(node.frameId),
    );
    const result: Arrangement = { nodes: [], frames: [] };
    if (withFrames.length + frames.length > 1) {
      const plan = planArrangement(withFrames, frames, links);
      const insides = await Promise.all(plan.inside.map(layOut));
      const all = plan.arranged(insides, await layOut(plan.outside(insides)));
      result.nodes.push(...all.nodes);
      result.frames.push(...all.frames);
    }
    // Some of what is in a frame that stays where it is, but gets larger if they need it.
    const others = nodes.filter(
      (node) => node.frameId !== null && !moving.has(node.frameId) && isWanted(node),
    );
    for (const [frameId, part] of Map.groupBy(others, (node) => node.frameId!)) {
      if (part.length < 2) continue;
      const partIds = new Set(part.map(({ id }) => id));
      const places = await layOut({
        boxes: part.map(({ id, width, height }) => ({ id, width, height })),
        links: links.filter(({ source, target }) => partIds.has(source) && partIds.has(target)),
      });
      const shift = shiftBetween(part, [...places.values()]);
      const arranged = part.map((node) => {
        const { x, y } = places.get(node.id)!;
        return { ...node, x: Math.round(x + shift.x), y: Math.round(y + shift.y) };
      });
      result.nodes.push(...arranged.map(({ id, x, y }) => ({ id, x, y, frameId })));
      result.frames.push({ id: frameId, ...grownFor(boardFrames.get(frameId)!, arranged) });
    }
    if (result.nodes.length + result.frames.length === 0) return;
    actions.arrange(result);
    if (!ids) setTimeout(() => void flow.fitView(FIT_VIEW));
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
    addFrameNear: (client: { x: number; y: number }) => {
      const { x, y } = flow.screenToFlowPosition(client);
      const { width, height } = DEFAULT_FRAME_SIZE;
      drawFrame({ x: x - width / 2, y: y - height / 2, width, height }, []);
    },
    /** What was moved on the canvas, as it is stored. */
    placesOf: (moved: readonly CanvasNode[]) => {
      const places = moved.map((node) => {
        const { x, y } = placeOf(node);
        return { type: node.type, place: { id: node.id, x: Math.round(x), y: Math.round(y) } };
      });
      const of = (type: CanvasNode['type']) =>
        places.filter((it) => it.type === type).map(({ place }) => place);
      return { nodes: of('concept'), frames: of('frame') };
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
        ...placeOf(node),
        width: node.width ?? 0,
        height: node.height ?? 0,
      };
      const { x, y } = centerOf(box);
      select([nodeId]);
      void flow.setCenter(x, y, { zoom: Math.max(0.9, flow.getZoom()), duration: 260 });
    },
  };
}
