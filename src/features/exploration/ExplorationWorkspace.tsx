import { useReactFlow } from '@xyflow/react';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Concept, Id } from '@/domain';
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
import { routes, usePeek } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { usePreferences } from '@/shared/preferences';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';
import { ExplorationHeader } from './ExplorationHeader';
import { canvasMenu, conceptNodeMenu, type ExplorationCommands } from './exploration-menus';
import { explorationMemory } from './exploration-memory';
import type { Placement } from './place-concepts';
import { openSaveMenu } from './save-as-board';
import { TopicLegend } from './TopicLegend';
import { useExploration } from './use-exploration';
import { useExplorationUrl } from './use-exploration-url';

/**
 * Discovers what is connected to a concept across all boards. Everything here is temporary:
 * expanding, hiding and moving never change a board.
 */
export function ExplorationWorkspace({ concept }: { concept: Concept }) {
  const centerId = concept.id;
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
  const { nodes, edges, total, state, setState } = useExploration({
    centerId,
    depth: url.depth,
    direction: url.direction,
    typeIds: url.typeIds,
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
    open: (id) => peek.open({ type: 'concept', id }),
    openQuestions: (id) => {
      showConceptTab('questions');
      peek.open({ type: 'concept', id });
    },
    exploreFrom: url.exploreFrom,
    expand: (id) => setState({ ...state, expandedIds: [...expandedIds, id] }),
    collapse: (id) =>
      setState({ ...state, expandedIds: expandedIds.filter((expanded) => expanded !== id) }),
    hide: (ids) =>
      setState({
        ...state,
        hiddenIds: [...hiddenIds, ...ids.filter((id) => id !== centerId)],
      }),
    connect: (conceptId) => openConnectionPicker(elementOf(conceptId), { conceptId }),
    addToBoard: (id) => openBoardPicker(elementOf(id), [id]),
    showBoard: (boardId, conceptId) => void navigate(routes.board(boardId, conceptId)),
    reset: () => {
      setTopicId(null);
      setState({ expandedIds: [], hiddenIds: [], placement: new Map() });
      setTimeout(commands.fit);
    },
    fit: () => void flow.fitView(FIT_VIEW),
  };

  const [single] = selectedIds.size === 1 ? selectedIds : [];
  const onSingle = (run: (id: Id) => void) => () => single && run(single);
  const enabled = single !== undefined;
  useShortcut(SHORTCUTS.tableOpen.keys, onSingle(commands.open), { enabled });
  useShortcut(SHORTCUTS.boardExplore.keys, onSingle(commands.exploreFrom), { enabled });
  useShortcut(SHORTCUTS.boardConnect.keys, onSingle(commands.connect), { enabled });
  useShortcut([SHORTCUTS.boardRemove.keys, 'backspace'], () => commands.hide([...selectedIds]), {
    enabled: selectedIds.size > 0,
  });
  useShortcut(SHORTCUTS.boardFit.keys, commands.fit);
  useShortcut(SHORTCUTS.closePanel.keys, () => canvas.select([]), {
    enabled: selectedIds.size > 0,
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ExplorationHeader
        concept={concept}
        shown={nodes.length}
        total={total}
        url={url}
        onSave={(anchor) =>
          openSaveMenu(
            anchor,
            concept,
            placement,
            (boardId) => void navigate(routes.board(boardId)),
          )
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
            fitViewOptions={FIT_VIEW}
            onInit={() => setReady(true)}
            onMoveEnd={(_, viewport) => explorationMemory.keepViewport(centerId, viewport)}
            onNodeDoubleClick={(_, node) => commands.open(node.id)}
            onNodeDragStop={(_, __, moved) =>
              setState({ ...state, placement: movedTo(placement, moved) })
            }
            onSelectionDragStop={(_, moved) =>
              setState({ ...state, placement: movedTo(placement, moved) })
            }
            onNodeContextMenu={(event, node) => {
              event.preventDefault();
              canvas.select([node.id]);
              openMenu(
                { x: event.clientX, y: event.clientY },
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
        {nodes.length === 1 && (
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

function movedTo(placement: Placement, moved: readonly ConceptNode[]): Placement {
  const next = new Map(placement);
  for (const { id, position } of moved) {
    const box = next.get(id);
    if (box) next.set(id, { ...box, x: Math.round(position.x), y: Math.round(position.y) });
  }
  return next;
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
