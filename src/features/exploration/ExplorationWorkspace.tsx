import { useReactFlow } from '@xyflow/react';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Id } from '@/domain';
import {
  CanvasActionsContext,
  FIT_VIEW,
  fitBoxes,
  GraphCanvas,
  revealBoxes,
  useCanvasState,
  ZoomControls,
  type ConceptNode,
  type RelationshipEdge,
} from '@/features/graph-canvas';
import {
  connectionMenu,
  openBoardPicker,
  openConnectionPicker,
  showConceptTab,
} from '@/features/knowledge';
import { questionActions } from '@/features/questions';
import { routes, usePeek } from '@/navigation';
import { LINE_WORDS } from '@/shared/config/space';
import { plural } from '@/shared/lib/format';
import { usePreferences } from '@/shared/preferences';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';
import { toastUndo } from '@/shared/ui/toast';
import { ExplorationHeader } from './ExplorationHeader';
import type { ExplorationCenter } from './exploration-center';
import {
  canvasMenu,
  conceptNodeMenu,
  questionNodeMenu,
  type ExplorationCommands,
} from './exploration-menus';
import { EMPTY_PICTURE, redoIn, undoIn, withStep, type Picture } from './exploration-history';
import { explorationMemory } from './exploration-memory';
import type { Placement } from './place-concepts';
import { openSaveMenu } from './save-as-board';
import { TopicLegend } from './TopicLegend';
import { isConnection, useExploration } from './use-exploration';
import { useExplorationUrl } from './use-exploration-url';

/**
 * Discovers what is connected to a concept across all boards. Everything here is temporary:
 * expanding, hiding and moving never change a board.
 */
export function ExplorationWorkspace({ center }: { center: ExplorationCenter }) {
  const centerId = center.id;
  const isQuestion = (id: Id) => center.type === 'question' && id === centerId;
  const flow = useReactFlow<ConceptNode, RelationshipEdge>();
  const navigate = useNavigate();
  const peek = usePeek();
  const url = useExplorationUrl(centerId);
  const tool = usePreferences((preferences) => preferences.boardTool);
  const [topicId, setTopicId] = useState<Id | null>(null);
  const [selectedKey, setSelectedKey] = useState('');
  const [ready, setReady] = useState(false);
  const [initialViewport] = useState(() => explorationMemory.viewport(centerId));

  const selectedIds = useMemo(() => new Set(selectedKey.split(' ').filter(Boolean)), [selectedKey]);
  const { nodes, edges, total, state, setState, findLabels } = useExploration({
    center,
    depth: url.depth,
    direction: url.direction,
    typeIds: url.typeIds,
    labels: url.labels,
    topicId,
    selectedIds,
  });
  const canvas = useCanvasState({ nodes, edges });
  const nextKey = canvas.nodes
    .filter((node) => node.selected)
    .map((node) => node.id)
    .join(' ');
  if (nextKey !== selectedKey) setSelectedKey(nextKey);

  const { placement, expandedIds, hiddenIds } = state;
  const change = (label: string, picture: Partial<Picture>) =>
    setState(withStep(state, label, picture));
  const move = (moved: readonly ConceptNode[]) => {
    const next = movedTo(placement, moved);
    if (next === placement) return;
    const what = moved.length > 1 ? 'concepts' : isQuestion(moved[0]!.id) ? 'question' : 'concept';
    change(`Move ${what}`, { placement: next });
  };
  useShortcut(SHORTCUTS.undo.keys, () => {
    const undone = undoIn(state);
    setState(undone.state);
    toastUndo('undone', undone.result);
  });
  useShortcut([SHORTCUTS.redo.keys, 'mod+y'], () => {
    const redone = redoIn(state);
    setState(redone.state);
    toastUndo('redone', redone.result);
  });
  useRevealArrivals(placement, ready, (added, wasRearranged) => {
    if (wasRearranged) fitBoxes(flow, [...placement.values()]);
    else
      revealBoxes(
        flow,
        added.map((id) => placement.get(id)!),
      );
  });

  const elementOf = (conceptId: Id) =>
    document.querySelector(`[data-testid="node-${conceptId}"]`) ?? document.body;
  const commands: ExplorationCommands = {
    open: (id) => peek.open({ type: isQuestion(id) ? 'question' : 'concept', id }),
    openQuestions: (id) => {
      showConceptTab('questions');
      peek.open({ type: 'concept', id });
    },
    exploreFrom: (id) => {
      if (id !== centerId) url.exploreFrom(id);
    },
    expand: (id) => change(`Expand ${LINE_WORDS.many}`, { expandedIds: [...expandedIds, id] }),
    collapse: (id) =>
      change(`Collapse ${LINE_WORDS.many}`, {
        expandedIds: expandedIds.filter((expanded) => expanded !== id),
      }),
    hide: (ids) => {
      const others = ids.filter((id) => id !== centerId);
      if (others.length > 0)
        change(others.length === 1 ? 'Hide concept' : `Hide ${others.length} concepts`, {
          hiddenIds: [...hiddenIds, ...others],
        });
    },
    connect: (id) =>
      isQuestion(id)
        ? questionActions.chooseConcepts(elementOf(id), [id])
        : openConnectionPicker(elementOf(id), { conceptId: id }),
    addToBoard: (id) => openBoardPicker(elementOf(id), [id]),
    showBoard: (boardId, conceptId) => void navigate(routes.board(boardId, conceptId)),
    reset: () => {
      setTopicId(null);
      change('Start over', EMPTY_PICTURE);
      setTimeout(commands.fit);
    },
    fit: () => void flow.fitView(FIT_VIEW),
  };

  const [single] = selectedIds.size === 1 ? selectedIds : [];
  const onSingle = (run: (id: Id) => void) => () => single && run(single);
  const forSingle = { enabled: single !== undefined, outsidePanel: true };
  useShortcut(SHORTCUTS.tableOpen.keys, onSingle(commands.open), forSingle);
  useShortcut(SHORTCUTS.boardExplore.keys, onSingle(commands.exploreFrom), forSingle);
  useShortcut(SHORTCUTS.boardConnect.keys, onSingle(commands.connect), forSingle);
  useShortcut([SHORTCUTS.boardRemove.keys, 'backspace'], () => commands.hide([...selectedIds]), {
    enabled: selectedIds.size > 0,
    outsidePanel: true,
  });
  useShortcut(SHORTCUTS.boardFit.keys, commands.fit, { outsidePanel: true });
  useShortcut(SHORTCUTS.closePanel.keys, () => canvas.select([]), {
    enabled: selectedIds.size > 0,
    outsidePanel: true,
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ExplorationHeader
        center={center}
        shown={nodes.length}
        total={total}
        url={url}
        findLabels={findLabels}
        onSave={(anchor) =>
          openSaveMenu(anchor, center, placement, (boardId) => void navigate(routes.board(boardId)))
        }
      />
      <div className="relative min-h-0 flex-1">
        <CanvasActionsContext
          value={{
            renamingId: null,
            onRename: () => {},
            onRenameEnd: () => {},
            onResizeEnd: () => {},
            onExpand: commands.expand,
          }}
        >
          <GraphCanvas
            tool={tool}
            nodes={canvas.nodes}
            edges={canvas.edges}
            onNodesChange={canvas.onNodesChange}
            defaultViewport={initialViewport}
            fitView={!initialViewport}
            onInit={() => setReady(true)}
            onMoveEnd={(_, viewport) => explorationMemory.keepViewport(centerId, viewport)}
            onNodeDoubleClick={(_, node) => commands.open(node.id)}
            onNodeDragStop={(_, __, moved) => move(moved)}
            onSelectionDragStop={(_, moved) => move(moved)}
            onNodeContextMenu={(event, node) => {
              event.preventDefault();
              canvas.select([node.id]);
              const point = { x: event.clientX, y: event.clientY };
              if (isQuestion(node.id)) {
                openMenu(point, questionNodeMenu(node.id, commands));
                return;
              }
              openMenu(
                point,
                conceptNodeMenu(
                  {
                    conceptId: node.id,
                    isCenter: node.id === centerId,
                    isExpanded: expandedIds.includes(node.id),
                    hiddenCount: node.data.more ?? 0,
                  },
                  commands,
                ),
              );
            }}
            onEdgeContextMenu={(event, edge) => {
              event.preventDefault();
              if (!isConnection(edge.id)) return;
              const point = { x: event.clientX, y: event.clientY };
              openMenu(point, connectionMenu(edge.id, point));
            }}
            onPaneContextMenu={(event) => {
              event.preventDefault();
              openMenu({ x: event.clientX, y: event.clientY }, canvasMenu(commands));
            }}
          >
            <ZoomControls />
          </GraphCanvas>
        </CanvasActionsContext>
        <TopicLegend nodes={nodes} value={topicId} onChange={setTopicId} />
        {(expandedIds.length > 0 || hiddenIds.length > 0) && (
          <div
            role="status"
            className="absolute top-3 left-1/2 z-10 flex h-9 -translate-x-1/2 items-center gap-2 rounded-lg bg-raised pr-1.5 pl-3 whitespace-nowrap shadow-popup"
          >
            {[
              expandedIds.length > 0 && `${expandedIds.length} expanded`,
              hiddenIds.length > 0 && `${plural(hiddenIds.length, 'concept')} hidden`,
            ]
              .filter(Boolean)
              .join(', ')}
            <Button size="sm" onClick={commands.reset}>
              Start over
            </Button>
          </div>
        )}
        {nodes.length === 1 && center.type === 'question' && hiddenIds.length === 0 && (
          <div className="pointer-events-none absolute inset-x-0 top-1/2 mt-16 flex flex-col items-center gap-2 text-fg-faint">
            No knowledge is linked to this question yet.
            <Button
              variant="primary"
              className="pointer-events-auto"
              onClick={(event) => questionActions.chooseConcepts(event.currentTarget, [centerId])}
            >
              Link knowledge
            </Button>
          </div>
        )}
        {nodes.length === 1 && center.type === 'concept' && (
          <p className="pointer-events-none absolute inset-x-0 top-1/2 mt-14 text-center text-fg-faint">
            Nothing is connected in this way yet.
            <br />
            Right-click the concept to connect it.
          </p>
        )}
      </div>
    </div>
  );
}

/** The same placement when everything was put down where it was. */
function movedTo(placement: Placement, moved: readonly ConceptNode[]): Placement {
  const next = new Map(placement);
  let hasMoved = false;
  for (const { id, position } of moved) {
    const box = next.get(id);
    const [x, y] = [Math.round(position.x), Math.round(position.y)];
    if (!box || (box.x === x && box.y === y)) continue;
    next.set(id, { ...box, x, y });
    hasMoved = true;
  }
  return hasMoved ? next : placement;
}

/** Reports concepts that appeared since the last render, and whether others had to move. */
function useRevealArrivals(
  placement: Placement,
  ready: boolean,
  onArrival: (added: readonly Id[], wasRearranged: boolean) => void,
): void {
  const previous = useRef(placement);
  const report = useEffectEvent(onArrival);
  useEffect(() => {
    const before = previous.current;
    previous.current = placement;
    if (!ready || before === placement) return;
    const added = [...placement.keys()].filter((id) => !before.has(id));
    if (added.length === 0) return;
    const wasRearranged = [...placement].some(([id, box]) => {
      const old = before.get(id);
      return old !== undefined && (old.x !== box.x || old.y !== box.y);
    });
    report(added, wasRearranged);
  }, [placement, ready]);
}
