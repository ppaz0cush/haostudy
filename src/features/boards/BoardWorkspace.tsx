import { ReactFlowProvider, useReactFlow, type FinalConnectionState } from '@xyflow/react';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { boardScope, selectNodesByBoard, useEntities } from '@/data';
import { drawingOf, type Board, type Id } from '@/domain';
import {
  CanvasActionsContext,
  GraphCanvas,
  isConceptNode,
  positionOf,
  useCanvasState,
  ZoomControls,
  type CanvasNode,
  type RelationshipEdge,
} from '@/features/graph-canvas';
import {
  conceptActions,
  ConceptQuickAdd,
  connectionTypeMenu,
  editConnectionLabel,
  useLastConnection,
} from '@/features/knowledge';
import { usePreferences } from '@/shared/preferences';
import { openMenu } from '@/shared/ui/overlays';
import { anotherConnectionMenu } from './another-connection-menu';
import {
  edgeMenu,
  frameItselfMenu,
  nodeMenu,
  paneMenu,
  selectionMenu,
  suggestionMenu,
} from './board-menus';
import { ALL, type BoardView, type Suggestion } from './board-view';
import { useViewports } from './board-viewports';
import { BoardHeader } from './BoardHeader';
import { BoardSearch } from './BoardSearch';
import { DeleteBoardsDialog } from './DeleteBoardsDialog';
import { DrawnBoard } from './DrawnBoard';
import { isSuggestionNode, useBoardGraph } from './use-board-graph';
import { useBoardCommands, type AddRequest } from './use-board-commands';
import { useBoardShortcuts } from './use-board-shortcuts';
import { ViewBar } from './ViewBar';

const QUICK_ADD_WIDTH = 288;

interface BoardWorkspaceProps {
  board: Board;
  /** Concept to select and center, e.g. when coming from its detail panel. */
  focusConceptId?: Id | null;
  /** Shown instead of the board's name and topics when the board is part of another page. */
  heading?: ReactNode;
}

/** A board with its toolbar. Give it a `key` with the board's id. */
export function BoardWorkspace(props: BoardWorkspaceProps) {
  const drawingId = drawingOf(props.board);
  return (
    <>
      {drawingId ? (
        <DrawnBoard {...props} drawingId={drawingId} />
      ) : (
        <ReactFlowProvider>
          <Workspace {...props} />
        </ReactFlowProvider>
      )}
      <DeleteBoardsDialog />
    </>
  );
}

function Workspace({ board, focusConceptId, heading }: BoardWorkspaceProps) {
  const flow = useReactFlow<CanvasNode, RelationshipEdge>();
  const container = useRef<HTMLDivElement>(null);
  /** Null while it is not above the canvas. */
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const tool = usePreferences((state) => state.boardTool);
  const [view, setView] = useState<BoardView>(ALL);
  const [suggestions, setSuggestions] = useState<readonly Suggestion[]>([]);
  const [selectedKey, setSelectedKey] = useState('');
  const [selectedEdgeId, setSelectedEdgeId] = useState<Id | null>(null);
  const [renamingId, setRenamingId] = useState<Id | null>(null);
  const [adding, setAdding] = useState<(AddRequest & { left: number; top: number }) | null>(null);
  const [searching, setSearching] = useState(false);
  const [ready, setReady] = useState(false);
  /** Where the selection begins that is being drawn. */
  const [selectionStart, setSelectionStart] = useState<{ x: number; y: number } | null>(null);
  const [savedViewport] = useState(() => useViewports.getState().byBoard[board.id]);
  // Otherwise the first concept of an empty board would jump from the pointer into the middle.
  const [startedEmpty] = useState(() => !selectNodesByBoard(useEntities.getState()).has(board.id));

  const selectedConceptIds = useMemo(
    () => new Set(selectedKey.split(' ').filter(Boolean)),
    [selectedKey],
  );
  const graph = useBoardGraph(
    board,
    view,
    suggestions,
    selectedConceptIds,
    selectionStart !== null,
  );
  const canvas = useCanvasState(graph);
  const { nodes, select } = canvas;
  const conceptNodes = nodes.filter(isConceptNode);
  const nextKey = conceptNodes
    .filter((node) => node.selected)
    .map((node) => node.data.conceptId)
    .join(' ');
  if (nextKey !== selectedKey) setSelectedKey(nextKey);
  if (selectedEdgeId && nodes.some((node) => node.selected)) setSelectedEdgeId(null);
  // It may have been hidden, deleted or left without its concepts since. Keys must not act on it then.
  const shownEdgeId = graph.edges.some(({ id }) => id === selectedEdgeId) ? selectedEdgeId : null;
  const selectEdge = (id: Id | null) => {
    select([]);
    setSelectedEdgeId(id);
  };

  /** Opens the name field at the place where the new node will appear, inside the canvas. */
  const startAdding = (request: AddRequest | null) => {
    if (!request) return setAdding(null);
    const { left, top, width, height } = container.current!.getBoundingClientRect();
    const position = flow.flowToScreenPosition(request.center);
    setAdding({
      ...request,
      left: Math.max(8, Math.min(position.x - left - 60, width - QUICK_ADD_WIDTH - 8)),
      top: Math.max(8, Math.min(position.y - top - 18, height - 120)),
    });
  };

  const commands = useBoardCommands({
    board,
    view,
    setView,
    suggestions,
    setSuggestions,
    select,
    setRenamingId,
    setAdding: startAdding,
  });
  const { actions } = commands;
  const isTemporary = view.kind !== 'all' || suggestions.length > 0;
  const canvasCenter = () => {
    const { left, top, width, height } = container.current!.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  };

  /** Around the concepts that are selected, or in the middle. */
  const addFrame = () => {
    const chosen = conceptNodes.filter((node) => node.selected && !isSuggestionNode(node.id));
    if (chosen.length > 0) commands.addFrame(chosen.map(({ id }) => id));
    else commands.addFrameNear(canvasCenter());
  };

  useBoardShortcuts({
    board,
    commands,
    nodes,
    selectedEdgeId: shownEdgeId,
    canvasCenter,
    pointer: () => pointer.current ?? canvasCenter(),
    onFind: () => setSearching(true),
    onAddFrame: addFrame,
    isTemporary,
    clearSelection: () => selectEdge(null),
  });

  const revealFocus = useEffectEvent((conceptId: Id) => {
    const node = conceptNodes.find((candidate) => candidate.data.conceptId === conceptId);
    if (node) commands.reveal(node.id);
  });
  useEffect(() => {
    if (ready && focusConceptId) revealFocus(focusConceptId);
  }, [ready, focusConceptId]);

  /** Asks the canvas, and not `conceptNodes`: whatever depends on those makes all concepts be drawn again while one is dragged. */
  const conceptOf = (nodeId: string) => {
    const node = flow.getNode(nodeId);
    return node && isConceptNode(node) ? node.data.conceptId : undefined;
  };
  const storedNode = (nodeId: string) => useEntities.getState().boardNodes.get(nodeId);

  const storedFrame = (frameId: string) => useEntities.getState().boardFrames.get(frameId);

  const onDragStop = (moved: readonly CanvasNode[]) => {
    const places = commands.placesOf(moved.filter((node) => !isSuggestionNode(node.id)));
    const isMoved = ({ id, x, y }: { id: Id; x: number; y: number }) => {
      const stored = storedNode(id) ?? storedFrame(id);
      return stored && (Math.round(stored.x) !== x || Math.round(stored.y) !== y);
    };
    // Moving a suggestion means that it is wanted: it becomes part of the board.
    const adopted = moved.filter(isConceptNode).filter((node) => isSuggestionNode(node.id));
    const placed = actions.drop(
      { nodes: places.nodes.filter(isMoved), frames: places.frames.filter(isMoved) },
      adopted.map((node) => ({
        conceptId: node.data.conceptId,
        center: {
          x: node.position.x + (node.width ?? 0) / 2,
          y: node.position.y + (node.height ?? 0) / 2,
        },
      })),
    );
    if (adopted.length === 0) return;
    const adoptedIds = new Set(adopted.map((node) => node.data.conceptId));
    setSuggestions(suggestions.filter(({ conceptId }) => !adoptedIds.has(conceptId)));
    select(placed);
  };

  /** Whatever the rectangle touches is selected, but a frame only when all of it is inside. */
  const onSelectionEnd = (event: { clientX: number; clientY: number }) => {
    if (!selectionStart) return;
    setSelectionStart(null);
    const end = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const [left, right] = [selectionStart.x, end.x].toSorted((a, b) => a - b) as [number, number];
    const [top, bottom] = [selectionStart.y, end.y].toSorted((a, b) => a - b) as [number, number];
    const enclosed = nodes.filter(
      ({ type, position: { x, y }, width = 0, height = 0 }) =>
        type === 'frame' && x >= left && y >= top && x + width <= right && y + height <= bottom,
    );
    if (enclosed.length === 0) return;
    select([...conceptNodes.filter((node) => node.selected), ...enclosed].map(({ id }) => id));
  };

  /** Dropping a connection on a concept connects it; on empty space it asks for a new one. */
  const onConnectEnd = (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
    const source = state.fromNode && conceptOf(state.fromNode.id);
    if (!source || !('clientX' in event) || !state.to) return;
    const { typeId } = useLastConnection.getState();
    const targetId = state.toNode && conceptOf(state.toNode.id);
    if (targetId) {
      if (targetId === source) return;
      const known = useEntities.getState().relationships;
      const connect = (kind: Id) => {
        const relationshipId = actions.connect(source, targetId, kind);
        selectEdge(relationshipId);
        return relationshipId;
      };
      const relationshipId = connect(typeId);
      if (!relationshipId) return;
      // The usual kind is applied already; the menu offers to choose another one right away.
      const point = { x: event.clientX, y: event.clientY };
      openMenu(
        point,
        known.has(relationshipId)
          ? anotherConnectionMenu(source, targetId, connect)
          : connectionTypeMenu(relationshipId, board.id),
      );
      return;
    }
    const from = flow.flowToScreenPosition(state.from ?? { x: 0, y: 0 });
    const distance = Math.hypot(event.clientX - from.x, event.clientY - from.y);
    if (distance > 30) startAdding({ center: state.to, connectFrom: source });
  };

  const finishAdding = (
    add: (request: AddRequest, typeId: Id | undefined) => readonly (Id | null)[],
  ) => {
    if (!adding) return;
    const typeId = adding.connectFrom ? useLastConnection.getState().typeId : undefined;
    const added = add(adding, typeId).filter((id) => id !== null);
    setAdding(null);
    select(added);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <BoardHeader
        board={board}
        heading={heading}
        conceptCount={graph.nodes.filter(isConceptNode).length - suggestions.length}
        connectionCount={graph.edges.length}
        commands={commands}
        onAdd={() => commands.addConceptNear(canvasCenter())}
        onAddFrame={addFrame}
        onFind={() => setSearching(true)}
      />
      <div
        ref={container}
        className="relative min-h-0 flex-1"
        onPointerMove={({ clientX: x, clientY: y }) => {
          pointer.current = { x, y };
        }}
        onPointerLeave={() => {
          pointer.current = null;
        }}
        onDoubleClick={(event) => {
          if ((event.target as Element).classList.contains('react-flow__pane')) {
            commands.addConceptAt({ x: event.clientX, y: event.clientY });
          }
        }}
      >
        <CanvasActionsContext
          value={{
            renamingId,
            onRename: (nodeId, title) => {
              if (storedFrame(nodeId)) {
                commands.actions.updateFrames([{ id: nodeId, title }], 'Rename frame');
                return;
              }
              const conceptId = conceptOf(nodeId);
              if (!conceptId) return;
              const scope = boardScope(board.id);
              conceptActions.update([conceptId], { title }, 'Rename concept', scope);
            },
            onRenameEnd: () => setRenamingId(null),
            onResizeEnd: (nodeId, box) => {
              const drawn = graph.nodes.find(({ id }) => id === nodeId);
              const height = Math.round(box.height);
              if (drawn?.type === 'frame') {
                const { x, y } = box;
                const place = { x: Math.round(x), y: Math.round(y) };
                const frame = { id: nodeId, ...place, width: Math.round(box.width), height };
                actions.updateFrames([frame], 'Resize frame');
                return;
              }
              const place = positionOf({ position: box, parentId: drawn?.parentId }, (id) =>
                graph.nodes.find((node) => node.id === id),
              );
              actions.update(
                [
                  {
                    id: nodeId,
                    x: Math.round(place.x),
                    y: Math.round(place.y),
                    width: Math.round(box.width),
                    // What only the lines of the title need goes away with them.
                    ...(height !== drawn?.height && { height }),
                  },
                ],
                'Resize concept',
              );
            },
            onExpand: commands.expand,
            onKeep: (conceptId) => commands.keepSuggestions([conceptId]),
          }}
        >
          <GraphCanvas
            tool={tool}
            nodes={nodes}
            edges={canvas.edges.map((edge) =>
              edge.id === selectedEdgeId ? { ...edge, selected: true } : edge,
            )}
            onNodesChange={canvas.onNodesChange}
            defaultViewport={savedViewport}
            fitView={!savedViewport && !startedEmpty}
            onInit={() => setReady(true)}
            onMoveStart={(event) => event && setAdding(null)}
            onMoveEnd={(_, viewport) => {
              if (isTemporary) return;
              useViewports.setState(({ byBoard }) => ({
                byBoard: { ...byBoard, [board.id]: viewport },
              }));
            }}
            onPaneClick={() => {
              setAdding(null);
              setSelectedEdgeId(null);
            }}
            onNodeDoubleClick={(_, node) => {
              if (renamingId === node.id) return;
              if (isConceptNode(node)) commands.open(node.data.conceptId);
              else commands.rename(node.id);
            }}
            onNodeDragStop={(_, __, moved) => onDragStop(moved)}
            onSelectionStart={({ clientX: x, clientY: y }) =>
              setSelectionStart(flow.screenToFlowPosition({ x, y }))
            }
            onSelectionEnd={onSelectionEnd}
            onSelectionDragStop={(_, moved) => onDragStop(moved)}
            onConnectEnd={onConnectEnd}
            connectOnClick={false}
            onEdgeClick={(_, edge) => selectEdge(edge.id)}
            onEdgeDoubleClick={(event, edge) =>
              editConnectionLabel(edge.id, { x: event.clientX, y: event.clientY }, board.id)
            }
            onNodeContextMenu={(event, node) => {
              event.preventDefault();
              const point = { x: event.clientX, y: event.clientY };
              const selected = nodes.filter(
                ({ selected: isSelected, id }) => isSelected && !isSuggestionNode(id),
              );
              const stored = storedNode(node.id);
              const frame = storedFrame(node.id);
              if (node.selected && selected.length > 1) {
                openMenu(
                  point,
                  selectionMenu(
                    selected.flatMap(({ id }) => storedNode(id) ?? []),
                    selected.flatMap(({ id }) => storedFrame(id) ?? []),
                    commands,
                  ),
                );
              } else if (frame) {
                select([node.id]);
                openMenu(point, frameItselfMenu(frame, commands));
              } else if (stored) {
                select([node.id]);
                openMenu(point, nodeMenu(stored, commands));
              } else if (isConceptNode(node)) {
                const all = suggestions.map(({ conceptId }) => conceptId);
                openMenu(point, suggestionMenu(node.data.conceptId, all, commands));
              }
            }}
            onSelectionContextMenu={(event, selected) => {
              event.preventDefault();
              const stored = selected.flatMap(({ id }) => storedNode(id) ?? []);
              const frames = selected.flatMap(({ id }) => storedFrame(id) ?? []);
              openMenu(
                { x: event.clientX, y: event.clientY },
                selectionMenu(stored, frames, commands),
              );
            }}
            onPaneContextMenu={(event) => {
              event.preventDefault();
              const point = { x: event.clientX, y: event.clientY };
              openMenu(point, paneMenu(board, point, commands));
            }}
            onEdgeContextMenu={(event, edge) => {
              event.preventDefault();
              selectEdge(edge.id);
              const point = { x: event.clientX, y: event.clientY };
              openMenu(point, edgeMenu(board.id, edge.id, point));
            }}
          >
            <ZoomControls />
          </GraphCanvas>
        </CanvasActionsContext>
        <ViewBar
          view={view}
          shownCount={graph.shownCount}
          suggestionCount={suggestions.length}
          onChange={setView}
          onExplore={commands.explore}
          onKeepAll={() => commands.keepSuggestions(suggestions.map(({ conceptId }) => conceptId))}
          onClear={commands.clearView}
        />
        {searching && (
          <BoardSearch
            nodes={conceptNodes}
            onShow={commands.reveal}
            onClose={() => setSearching(false)}
          />
        )}
        {adding && (
          <div className="absolute z-20" style={{ left: adding.left, top: adding.top }}>
            <ConceptQuickAdd
              placeholder={adding.connectFrom ? 'Connected concept' : 'Concept name'}
              getHint={(concept) =>
                conceptNodes.some((node) => node.data.conceptId === concept.id)
                  ? 'on this board'
                  : undefined
              }
              onCancel={() => setAdding(null)}
              onPick={(concept) =>
                finishAdding((request, typeId) =>
                  actions.place(
                    [{ conceptId: concept.id, center: commands.centerFor(request, concept.title) }],
                    request.connectFrom,
                    typeId,
                  ),
                )
              }
              onCreate={(title) =>
                finishAdding((request, typeId) => [
                  actions.create(
                    title,
                    commands.centerFor(request, title),
                    request.connectFrom,
                    typeId,
                  ),
                ])
              }
            />
          </div>
        )}
        {graph.nodes.length === 0 && !adding && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <p className="text-center text-fg-faint">
              Double-click anywhere to add a concept.
              <br />
              Existing concepts are suggested while you type.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
