import './graph.css';
import {
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  type FinalConnectionState,
} from '@xyflow/react';
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { useStore } from 'zustand';
import { historyTurns, redo, takeTurn, undo, useEntities } from '@/data';
import { findFrame, findNode, resizeFrame, resizeNode, type Box, type Point } from '@/domain';
import {
  ArrowSignContext,
  ArrowView,
  type ArrowEdge,
  CanvasActionsContext,
  centerOf,
  GraphCanvas,
  positionOf,
  revealBoxes,
  useCanvasState,
  ZoomControls,
  FrameView,
} from '@/features/graph-canvas';
import { openConcept } from '@/navigation';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { setPreferences, usePreferences } from '@/shared/preferences';
import { isEditable, keyOf } from '@/shared/shortcuts';
import { Loading } from '@/shared/ui/feedback';
import { openMenu } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import type { DrawingEditorProps } from '../engine';
import { LinkBar } from '../LinkBar';
import { loadFont } from '../text-lines';
import { sayUndo } from '../say-undo';
import { rememberView, useViewports } from '../viewports';
import { Signs } from '../nodes/Signs';
import { copyTo, readPasted } from './clipboard';
import { createGraphEditing, shownGraph } from './editing';
import { FindOnGraph } from './FindOnGraph';
import { ArrowBar, NodeBar, SelectionBar } from './GraphBar';
import { GraphToolbar } from './GraphToolbar';
import { arrowsOn, existingConcept, toDraft, useKnowledge, wordsOf } from './knowledge';
import {
  arrangeEntry,
  arrowMenu,
  canvasMenu,
  frameMenu,
  nodeMenu,
  selectionMenu,
  type MenuContext,
} from './menus';
import { isThing, toCanvas, type GraphCanvasNode } from './nodes';
import { ThingActionsContext, ThingView } from './ThingView';
import { useGraphCommands } from './use-graph-commands';

const nodeTypes = { thing: ThingView, frame: FrameView };
const edgeTypes = { arrow: ArrowView };

/** These do the same as everywhere else in the app. All others belong to the canvas while it has the focus. */
const KEYS_OF_APP: ReadonlySet<string> = new Set([
  'mod+k',
  'mod+s',
  'mod+shift+e',
  'alt+arrowup',
  'alt+arrowdown',
  'alt+arrowleft',
  'alt+arrowright',
]);
const NUDGES: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
/** What opens beside the canvas may have to be loaded first. */
const UNTIL_LAID_OUT = 1_500;
/** Dropping an arrow nearer than this to where it began means nothing. */
const NEAR = 30;

export function GraphEditor(props: DrawingEditorProps) {
  // Without the font, it is only a little less exact.
  const { value } = useLoaded(null, () =>
    loadFont().then(
      () => true,
      () => true,
    ),
  );
  return value ? (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  ) : (
    <Loading className="h-full" />
  );
}

function Canvas({
  drawingId,
  content,
  onChange,
  onWriting,
  onClose,
  pageOf = null,
}: DrawingEditorProps) {
  const flow = useReactFlow<GraphCanvasNode, ArrowEdge>();
  const area = useRef<HTMLDivElement>(null);
  /** Null while it is not above the canvas. */
  const pointer = useRef<Point | null>(null);
  const knowledge = useKnowledge();
  const tool = usePreferences((state) => state.boardTool);
  const labels = usePreferences((state) => state.boardLabels);

  const [editing] = useState(() => createGraphEditing(content.scene, takeTurn()));
  useLayoutEffect(() =>
    editing.surroundWith({
      wordsOf: (node) => wordsOf(node, useEntities.getState()),
      history: {
        takeTurn,
        turns: () => historyTurns(),
        undo: () => sayUndo('undone', undo()),
        redo: () => sayUndo('redone', redo()),
      },
      onChange: (next) => onChange(() => toDraft(next, useEntities.getState())),
      onWriting,
    }),
  );
  const graph = useStore(editing.store, (state) => state.graph);
  const writing = useStore(editing.store, (state) => state.writing);
  const known = useRef(content);
  useLayoutEffect(() => {
    if (known.current === content) return;
    known.current = content;
    editing.receive(content.scene);
  }, [content, editing]);
  const finishLast = useEffectEvent(() => editing.finish());
  // What was typed last is reported already. This only takes an empty new one away again.
  useEffect(() => () => finishLast(), []);

  const [selectedKey, setSelectedKey] = useState('');
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [isFinding, setFinding] = useState(false);
  /** With the keyboard, the bar would only cover what comes next. */
  const [isPointing, setPointing] = useState(false);
  const [isDragging, setDragging] = useState(false);
  /** Where the selection begins that is being drawn. */
  const [selectionStart, setSelectionStart] = useState<Point | null>(null);
  const [startedEmpty] = useState(() => graph.nodes.length + graph.frames.length === 0);
  const [savedView] = useState(() => useViewports.getState().byDrawing[drawingId]);

  const selectedIds = useMemo(() => new Set(selectedKey.split(' ').filter(Boolean)), [selectedKey]);
  const shown = useMemo(
    () => shownGraph(graph, writing, (node) => wordsOf(node, knowledge)),
    [graph, writing, knowledge],
  );
  const writingId = writing?.id ?? null;
  const isSelecting = selectionStart !== null;
  const onCanvas = useMemo(
    () =>
      toCanvas(shown, knowledge, {
        ...{ writingId, selectedIds, isSelecting },
        alwaysShowsWords: labels === 'always',
      }),
    [shown, knowledge, writingId, selectedIds, isSelecting, labels],
  );
  const canvas = useCanvasState(onCanvas);
  const { nodes, select: selectNodes } = canvas;
  const nextKey = nodes
    .filter(({ selected }) => selected)
    .map(({ id }) => id)
    .join(' ');
  if (nextKey !== selectedKey) setSelectedKey(nextKey);
  if (chosenId && nextKey) setChosenId(null);
  const selected = [...selectedIds];
  const arrow = chosenId ? arrowsOn(graph, knowledge).find(({ id }) => id === chosenId) : undefined;

  const focus = () => area.current?.focus({ preventScroll: true });
  useEffect(() => focus(), []);

  const select = (ids: readonly string[]) => {
    setChosenId(null);
    selectNodes(ids);
  };
  const choose = (id: string | null) => {
    editing.finish();
    selectNodes([]);
    setChosenId(id);
  };
  const elementOf = (id: string) =>
    area.current?.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"]`) ?? null;
  const commands = useGraphCommands({ editing, pageOf, select, choose, focus, elementOf });
  const context: MenuContext = { editing, commands, rename: setRenamingId, select };

  const middle = (): Point => {
    const box = area.current!.getBoundingClientRect();
    return flow.screenToFlowPosition({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  };
  const atPointer = () => (pointer.current ? flow.screenToFlowPosition(pointer.current) : middle());

  /** The page beside the canvas takes some of its room, and must not cover what it is about. */
  const stayVisible = (id: string) => {
    const canvasArea = area.current;
    const node = onCanvas.nodes.find((one) => one.id === id);
    if (!canvasArea || !node) return;
    const box = {
      ...positionOf(node, (other) => onCanvas.nodes.find((one) => one.id === other)),
      width: node.width ?? 0,
      height: node.height ?? 0,
    };
    const observer = new ResizeObserver(() => revealBoxes(flow, [box]));
    observer.observe(canvasArea);
    setTimeout(() => observer.disconnect(), UNTIL_LAID_OUT);
  };
  const openPage = (id: string) => {
    const conceptId = existingConcept(findNode(graph, id) ?? {}, knowledge);
    if (!conceptId) return;
    openConcept(conceptId);
    stayVisible(id);
  };

  const onDragStop = (moved: readonly GraphCanvasNode[]) => {
    setDragging(false);
    setPointing(true);
    const movedIds = new Set(moved.map(({ id }) => id));
    const places = moved
      // What is in a frame that was moved goes along with it.
      .filter(({ parentId }) => !parentId || !movedIds.has(parentId))
      .map((node) => ({ id: node.id, ...positionOf(node, (id) => flow.getNode(id)) }));
    const wanted = places.filter(({ id, x, y }) => {
      const stored = findNode(graph, id) ?? findFrame(graph, id);
      return stored && (stored.x !== Math.round(x) || stored.y !== Math.round(y));
    });
    if (wanted.length > 0) commands.place(wanted);
  };

  /** Whatever the rectangle touches is selected, but a frame only when all of it is inside. */
  const onSelectionEnd = (event: { clientX: number; clientY: number }) => {
    setPointing(true);
    if (!selectionStart) return;
    setSelectionStart(null);
    const end = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const [left, right] = [selectionStart.x, end.x].toSorted((a, b) => a - b) as [number, number];
    const [top, bottom] = [selectionStart.y, end.y].toSorted((a, b) => a - b) as [number, number];
    const enclosed = graph.frames.filter(
      ({ x, y, width, height }) =>
        x >= left && y >= top && x + width <= right && y + height <= bottom,
    );
    if (enclosed.length === 0) return;
    select([...selected, ...enclosed.map(({ id }) => id)]);
  };

  /** Onto a node, an arrow connects it; onto an empty place, it leads to a new one. */
  const onConnectEnd = (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
    const from = state.fromNode?.id;
    if (!from || !('clientX' in event) || !state.to) return;
    const at = { x: event.clientX, y: event.clientY };
    if (state.toNode) {
      if (state.toNode.id !== from) commands.connect(from, state.toNode.id, at);
      setPointing(true);
      return;
    }
    const begin = flow.flowToScreenPosition(state.from ?? { x: 0, y: 0 });
    if (Math.hypot(at.x - begin.x, at.y - begin.y) > NEAR) commands.add(state.to, from);
  };

  const addFrame = (center: Point) => {
    const ids = selected.filter((id) => findNode(graph, id));
    setRenamingId(commands.addFrame(ids, center));
  };

  const edit = (id: string) => {
    if (findFrame(graph, id)) setRenamingId(id);
    else editing.write(id);
  };
  const refer = (id: string, isNew: boolean) => {
    const box = elementOf(id)?.getBoundingClientRect();
    if (!box) return;
    commands.choosePointer(id, { x: box.left, y: box.bottom + 4 }, { isNew });
  };

  /** To the nearest node in this direction. What is far to the side counts less. */
  const goTo = (key: string) => {
    const all = commands.present().nodes;
    const from = all.find(({ id }) => id === selected[0]);
    const [right, down] = NUDGES[key]!;
    if (!from) {
      const center = middle();
      const distance = (box: Box) => {
        const { x, y } = centerOf(box);
        return Math.hypot(x - center.x, y - center.y);
      };
      const [nearest] = all.toSorted((a, b) => distance(a) - distance(b));
      if (nearest) select([nearest.id]);
      return;
    }
    const start = centerOf(from);
    const [next] = all
      .flatMap((node) => {
        const { x, y } = centerOf(node);
        const ahead = right * (x - start.x) + down * (y - start.y);
        const aside = Math.abs(right ? y - start.y : x - start.x);
        return node === from || ahead <= 6 ? [] : [{ id: node.id, distance: ahead + 2.2 * aside }];
      })
      .toSorted((a, b) => a.distance - b.distance);
    if (!next) return;
    select([next.id]);
    commands.reveal([next.id]);
  };

  const removeSelected = () => {
    if (selected.length > 0) commands.remove(selected);
    else if (arrow) commands.removeArrow(arrow.id);
  };

  /** Returns whether the key was for the graph. */
  const press = (event: KeyboardEvent): boolean => {
    const { key, shiftKey } = event;
    const pressed = keyOf(event.nativeEvent);
    // A button that was clicked keeps the focus, but only these keys mean it.
    const isOnButton = (event.target as Element).closest('button, a') !== null;
    if (isOnButton && ['Enter', ' ', 'Tab'].includes(key)) return false;
    const [only] = selected.length === 1 ? selected : [];
    const node = only ? findNode(graph, only) : undefined;
    switch (pressed) {
      case 'escape':
        if (selected.length > 0 || chosenId) {
          select([]);
          return true;
        }
        onClose();
        return true;
      case 'mod+z':
        editing.undo();
        return true;
      case 'mod+shift+z':
      case 'mod+y':
        editing.redo();
        return true;
      case 'mod+a':
        select([...graph.frames, ...graph.nodes].map(({ id }) => id));
        return true;
      case 'mod+d':
        commands.duplicate(selected);
        return true;
      case 'mod+f':
        setFinding(true);
        return true;
      case 'shift+1':
        commands.fit();
        return true;
      case 'delete':
      case 'backspace':
        if (!event.repeat) removeSelected();
        return true;
    }
    if (key in NUDGES) {
      if (event.altKey) return false;
      if (event.ctrlKey || event.metaKey || selected.length === 0) goTo(key);
      else {
        const [x, y] = NUDGES[key]!;
        const distance = shiftKey ? 40 : 8;
        commands.nudge(selected, x * distance, y * distance);
      }
      return true;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    switch (key === '@' ? '@' : pressed) {
      case 'n':
        commands.addNear(atPointer());
        return true;
      case 'tab':
        if (node) commands.addBeside(node.id);
        else commands.addNear(middle());
        return true;
      case 'enter':
      case 'f2':
        if (only) edit(only);
        else if (arrow) return openArrowMenu(arrow.id);
        return true;
      case 'f':
        addFrame(atPointer());
        return true;
      case 'h':
        setPreferences({ boardTool: 'hand' });
        return true;
      case 'v':
        setPreferences({ boardTool: 'select' });
        return true;
      case 'o':
        if (node) openPage(node.id);
        return true;
      case 'c':
        commands.makeConcepts(selected);
        return true;
      case '@':
        if (node) refer(node.id, false);
        return true;
      case 'm': {
        const anchor = node ? elementOf(node.id) : arrow && arrowElement(arrow.id);
        if (anchor) commands.showNote((node ?? arrow)!.id, anchor, true);
        return true;
      }
    }
    return false;
  };
  const arrowElement = (id: string) =>
    area.current?.querySelector(`.react-flow__edge[data-id="${CSS.escape(id)}"] text`) ?? null;
  const openArrowMenu = (id: string) => {
    const anchor = arrowElement(id);
    if (anchor) openMenu(anchor, arrowMenu(id, anchor, context));
    return true;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || isEditable(event.target)) return;
    if (press(event)) {
      setPointing(false);
      event.preventDefault();
      event.stopPropagation();
    } else if (!KEYS_OF_APP.has(keyOf(event.nativeEvent))) event.stopPropagation();
  };
  const onCopy = (event: ClipboardEvent, isCut: boolean) => {
    if (isEditable(event.target)) return;
    const part = commands.copy(selected);
    if (!part) return;
    event.preventDefault();
    copyTo(event.clipboardData, part);
    if (isCut) commands.remove(selected);
  };
  const onPaste = (event: ClipboardEvent) => {
    if (isEditable(event.target)) return;
    const part = readPasted(event.clipboardData);
    if (!part) return;
    event.preventDefault();
    if (part === 'too much') {
      toast({ title: 'Nothing was pasted', description: 'Every line would become a node.' });
    } else commands.paste(part, atPointer());
  };

  const onResized = (id: string, box: Box) => {
    const node = onCanvas.nodes.find((one) => one.id === id);
    const place = positionOf(
      { position: box, ...(node?.parentId && { parentId: node.parentId }) },
      (other) => onCanvas.nodes.find((one) => one.id === other),
    );
    editing.commit((copy) => {
      const next = { ...place, width: box.width, height: box.height };
      if (node && isThing(node)) resizeNode(copy, id, next);
      else resizeFrame(copy, id, next);
    });
  };

  const bar = ((): { boxes: readonly Box[]; content: ReactNode } | null => {
    if (!isPointing || writing || renamingId || isDragging || isSelecting) return null;
    const drawn = (ids: ReadonlySet<string>) =>
      commands.movable([...ids]).filter(({ id }) => ids.has(id));
    if (arrow) {
      const ends = drawn(new Set([arrow.from, arrow.to]));
      const [from, to] = ends;
      if (!from || !to) return null;
      const [a, b] = [centerOf(from), centerOf(to)];
      const box = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, width: 0, height: 24 };
      return { boxes: [box], content: <ArrowBar arrow={arrow} context={context} /> };
    }
    const [only] = selected;
    if (!only) return null;
    if (selected.length > 1) {
      return {
        boxes: drawn(selectedIds),
        content: <SelectionBar ids={selected} context={context} />,
      };
    }
    const node = findNode(graph, only);
    if (!node) return null;
    return {
      boxes: drawn(selectedIds),
      content: (
        <NodeBar
          node={node}
          knowledge={knowledge}
          context={context}
          onMore={(anchor) => openMenu(anchor, nodeMenu(only, anchor, context))}
        />
      ),
    };
  })();

  const contextMenu = (event: { clientX: number; clientY: number; preventDefault: () => void }) => {
    event.preventDefault();
    return { x: event.clientX, y: event.clientY };
  };
  return (
    <div
      ref={area}
      role="application"
      aria-label="Knowledge graph"
      tabIndex={0}
      className="relative size-full bg-bg outline-none"
      onKeyDown={onKeyDown}
      onCopy={(event) => onCopy(event, false)}
      onCut={(event) => onCopy(event, true)}
      onPaste={onPaste}
      onPointerMove={({ clientX: x, clientY: y }) => {
        pointer.current = { x, y };
      }}
      onPointerLeave={() => {
        pointer.current = null;
      }}
      onDoubleClick={(event) => {
        if (!(event.target as Element).classList.contains('react-flow__pane')) return;
        commands.add(flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }));
      }}
    >
      <CanvasActionsContext
        value={{
          renamingId,
          onRename: (id, title) =>
            editing.commit((copy) => {
              const frame = findFrame(copy, id);
              if (frame) frame.title = title;
            }),
          onRenameEnd: () => {
            setRenamingId(null);
            focus();
          },
          onResizeEnd: onResized,
          onExpand: () => {},
        }}
      >
        <ThingActionsContext
          value={{
            editing,
            onResized,
            onNote: commands.showNote,
            onOpened: stayVisible,
            onRefer: () => writingId && refer(writingId, writing?.isNew ?? false),
            onWritten: (goesOn) => {
              const id = editing.store.getState().writing?.id;
              if (goesOn) flushSync(() => editing.finish());
              const isStillThere = findNode(editing.store.getState().graph, id ?? '');
              if (goesOn && isStillThere) commands.addBeside(isStillThere.id);
              else focus();
            },
          }}
        >
          <ArrowSignContext
            value={({ id, ...sign }) => (
              <Signs
                {...sign}
                conceptId={null}
                onNote={(anchor, isWriting) => commands.showNote(id, anchor, isWriting)}
              />
            )}
          >
            <GraphCanvas<GraphCanvasNode, ArrowEdge>
              tool={tool}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              nodes={nodes}
              edges={canvas.edges.map((edge) =>
                edge.id === chosenId ? { ...edge, selected: true } : edge,
              )}
              onNodesChange={canvas.onNodesChange}
              nodesFocusable={false}
              {...(savedView && { defaultViewport: savedView })}
              fitView={!savedView && !startedEmpty}
              onMoveEnd={(_, view) => rememberView(drawingId, view)}
              onPaneClick={() => {
                editing.finish();
                setChosenId(null);
                focus();
              }}
              onNodeClick={(event, { id }) => {
                if (writingId === id || isEditable(event.target)) return;
                setChosenId(null);
                setPointing(true);
                focus();
              }}
              onNodeDoubleClick={(event, { id }) => {
                if (writingId !== id && !isEditable(event.target)) edit(id);
              }}
              onNodeDragStart={() => {
                editing.finish();
                setDragging(true);
              }}
              onNodeDragStop={(_, __, moved) => onDragStop(moved)}
              onSelectionDragStart={() => setDragging(true)}
              onSelectionDragStop={(_, moved) => onDragStop(moved)}
              onSelectionStart={({ clientX: x, clientY: y }) =>
                setSelectionStart(flow.screenToFlowPosition({ x, y }))
              }
              onSelectionEnd={onSelectionEnd}
              onConnectEnd={onConnectEnd}
              connectOnClick={false}
              onEdgeClick={(_, { id }) => {
                choose(id);
                setPointing(true);
                focus();
              }}
              onEdgeDoubleClick={(event, { id }) => {
                const at = { x: event.clientX, y: event.clientY };
                openMenu(at, arrowMenu(id, at, context));
              }}
              onNodeContextMenu={(event, { id }) => {
                // In an open text, it is the menu of the browser, for example to paste.
                if (isEditable(event.target)) return;
                const at = contextMenu(event);
                if (selectedIds.has(id) && selected.length > 1) {
                  return openMenu(at, selectionMenu(selected, context));
                }
                select([id]);
                openMenu(
                  at,
                  findFrame(graph, id) ? frameMenu(id, context) : nodeMenu(id, at, context),
                );
              }}
              onSelectionContextMenu={(event) =>
                openMenu(contextMenu(event), selectionMenu(selected, context))
              }
              onPaneContextMenu={(event) => {
                const at = contextMenu(event);
                openMenu(at, canvasMenu(flow.screenToFlowPosition(at), context));
              }}
              onEdgeContextMenu={(event, { id }) => {
                const at = contextMenu(event);
                choose(id);
                openMenu(at, arrowMenu(id, at, context));
              }}
            >
              <ZoomControls />
              {bar && bar.boxes.length > 0 && <BarAt boxes={bar.boxes}>{bar.content}</BarAt>}
            </GraphCanvas>
          </ArrowSignContext>
        </ThingActionsContext>
      </CanvasActionsContext>
      <GraphToolbar
        onUndo={() => {
          editing.undo();
          focus();
        }}
        onRedo={() => {
          editing.redo();
          focus();
        }}
        onFind={() => setFinding(true)}
        onAdd={() => commands.addNear(middle())}
        onAddFrame={() => addFrame(middle())}
        arrange={arrangeEntry(context).items}
      />
      {isFinding && (
        <FindOnGraph
          nodes={graph.nodes.map((node) => ({
            id: node.id,
            words: [wordsOf(node, knowledge), node.note ?? ''].join(' ').trim(),
          }))}
          onShow={(id) => {
            select([id]);
            const node = commands.present().nodes.find((one) => one.id === id);
            if (!node) return;
            const { x, y } = centerOf(node);
            void flow.setCenter(x, y, { zoom: Math.max(0.9, flow.getZoom()), duration: 260 });
          }}
          onClose={() => {
            setFinding(false);
            focus();
          }}
        />
      )}
      {graph.nodes.length + graph.frames.length === 0 && (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-center text-fg-faint">
          Double-click anywhere and type. Tab adds a connected one.
        </p>
      )}
    </div>
  );
}

/** Stays at what is selected while the canvas moves, and inside of the canvas. */
function BarAt({ boxes, children }: { boxes: readonly Box[]; children: ReactNode }) {
  const { x, y, zoom } = useViewport();
  const box = {
    left: Math.min(...boxes.map((one) => one.x)) * zoom + x,
    top: Math.min(...boxes.map((one) => one.y)) * zoom + y,
    right: Math.max(...boxes.map((one) => one.x + one.width)) * zoom + x,
    bottom: Math.max(...boxes.map((one) => one.y + one.height)) * zoom + y,
  };
  return (
    <LinkBar box={box} label="What is selected">
      {children}
    </LinkBar>
  );
}
