import { useReactFlow } from '@xyflow/react';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ContextType } from 'react';
import { selectAdjacency, useEntities } from '@/data';
import type { Concept, Id } from '@/domain';
import { openLinePicker } from '@/features/concepts';
import { lineMenu, showLineNote, Signs } from '@/features/drawings';
import {
  ArrowSignContext,
  ArrowView,
  FIT_VIEW,
  fitBoxes,
  GraphCanvas,
  keepVisible,
  revealBoxes,
  useCanvasState,
  ZoomControls,
  type ArrowEdge,
} from '@/features/graph-canvas';
import { openConcept } from '@/navigation';
import { useSameActions } from '@/shared/hooks/use-same-actions';
import { plural } from '@/shared/lib/format';
import { usePreferences } from '@/shared/preferences';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';
import { toastUndo } from '@/shared/ui/toast';
import { ExpandContext, ExploredConcept, type ExploredNode } from './ExploredConcept';
import { ExplorationHeader } from './ExplorationHeader';
import { canvasMenu, exploredMenu, type ExplorationCommands } from './exploration-menus';
import { EMPTY_PICTURE, redoIn, undoIn, withStep, type Picture } from './exploration-history';
import { explorationMemory } from './exploration-memory';
import type { Placement } from './place-concepts';
import { TopicLegend } from './TopicLegend';
import { useExploration } from './use-exploration';
import { useExplorationUrl } from './use-exploration-url';

const nodeTypes = { concept: ExploredConcept };
const edgeTypes = { arrow: ArrowView };

const showSign: ContextType<typeof ArrowSignContext> = ({ id, ...sign }) => (
  <Signs
    {...sign}
    conceptId={null}
    onNote={(anchor, isWriting) => showLineNote(id, anchor, isWriting)}
  />
);

/** The concepts and lines around one concept. Everything here is temporary: expanding, hiding and moving never change a drawing. */
export function Exploration({ center }: { center: Concept }) {
  const centerId = center.id;
  const flow = useReactFlow<ExploredNode, ArrowEdge>();
  const url = useExplorationUrl(centerId);
  const tool = usePreferences((preferences) => preferences.boardTool);
  const [topicId, setTopicId] = useState<Id | null>(null);
  const [selectedKey, setSelectedKey] = useState('');
  const [ready, setReady] = useState(false);
  const [initialViewport] = useState(() => explorationMemory.viewport(centerId));

  const selectedIds = useMemo(() => new Set(selectedKey.split(' ').filter(Boolean)), [selectedKey]);
  const { nodes, edges, total, state, setState, findLabels } = useExploration({
    centerId,
    depth: url.depth,
    direction: url.direction,
    typeIds: url.typeIds,
    labels: url.labels,
    topicId,
    selectedIds,
  });
  const hasLines = useEntities((entities) => selectAdjacency(entities).has(centerId));
  const canvas = useCanvasState({ nodes, edges });
  const nextKey = canvas.nodes
    .filter((node) => node.selected)
    .map((node) => node.id)
    .join(' ');
  if (nextKey !== selectedKey) setSelectedKey(nextKey);

  const { placement, expandedIds, hiddenIds } = state;
  const change = (label: string, picture: Partial<Picture>) =>
    setState(withStep(state, label, picture));
  const move = (moved: readonly ExploredNode[]) => {
    const next = movedTo(placement, moved);
    if (next === placement) return;
    change(moved.length > 1 ? 'Move concepts' : 'Move concept', { placement: next });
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

  const commands: ExplorationCommands = {
    open: (id) => {
      openConcept(id);
      const box = placement.get(id);
      if (box) keepVisible(flow, box);
    },
    exploreFrom: (id) => {
      if (id !== centerId) url.exploreFrom(id);
    },
    expand: (id) => change('Expand lines', { expandedIds: [...expandedIds, id] }),
    collapse: (id) =>
      change('Collapse lines', {
        expandedIds: expandedIds.filter((expanded) => expanded !== id),
      }),
    hide: (ids) => {
      const others = ids.filter((id) => id !== centerId);
      if (others.length > 0)
        change(others.length === 1 ? 'Hide concept' : `Hide ${others.length} concepts`, {
          hiddenIds: [...hiddenIds, ...others],
        });
    },
    drawLine: (id) => {
      const node = document.querySelector(`[data-testid="node-${id}"]`);
      openLinePicker(node ?? document.body, id);
    },
    reset: () => {
      setTopicId(null);
      change('Start over', EMPTY_PICTURE);
      setTimeout(commands.fit);
    },
    fit: () => void flow.fitView(FIT_VIEW),
  };

  const { expand } = useSameActions({ expand: commands.expand });
  const [single] = selectedIds.size === 1 ? selectedIds : [];
  const onSingle = (run: (id: Id) => void) => () => single && run(single);
  const forSingle = { enabled: single !== undefined, outsidePanel: true };
  useShortcut(SHORTCUTS.graphOpen.keys, onSingle(commands.open), forSingle);
  useShortcut(SHORTCUTS.explore.keys, onSingle(commands.exploreFrom), forSingle);
  useShortcut(SHORTCUTS.exploreLine.keys, onSingle(commands.drawLine), forSingle);
  useShortcut([SHORTCUTS.exploreHide.keys, 'backspace'], () => commands.hide([...selectedIds]), {
    enabled: selectedIds.size > 0,
    outsidePanel: true,
  });
  useShortcut(SHORTCUTS.graphFit.keys, commands.fit, { outsidePanel: true });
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
      />
      <div className="relative min-h-0 flex-1">
        <ExpandContext value={expand}>
          <ArrowSignContext value={showSign}>
            <GraphCanvas<ExploredNode, ArrowEdge>
              tool={tool}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              nodes={canvas.nodes}
              edges={canvas.edges}
              onNodesChange={canvas.onNodesChange}
              defaultViewport={initialViewport}
              fitView={!initialViewport}
              // A click would leave the keyboard at the one before.
              nodesFocusable={false}
              onInit={() => setReady(true)}
              onMoveEnd={(_, viewport) => explorationMemory.keepViewport(centerId, viewport)}
              onNodeClick={({ shiftKey, ctrlKey, metaKey }, node) => {
                // With these, several are selected.
                if (!shiftKey && !ctrlKey && !metaKey) commands.open(node.id);
              }}
              onNodeDragStop={(_, __, moved) => move(moved)}
              onSelectionDragStop={(_, moved) => move(moved)}
              onNodeContextMenu={(event, node) => {
                event.preventDefault();
                canvas.select([node.id]);
                const point = { x: event.clientX, y: event.clientY };
                openMenu(
                  point,
                  exploredMenu(
                    {
                      conceptId: node.id,
                      isCenter: node.id === centerId,
                      isExpanded: expandedIds.includes(node.id),
                      hiddenCount: node.data.more,
                    },
                    commands,
                    point,
                  ),
                );
              }}
              onEdgeContextMenu={(event, edge) => {
                event.preventDefault();
                const point = { x: event.clientX, y: event.clientY };
                openMenu(point, lineMenu(edge.id, point));
              }}
              onPaneContextMenu={(event) => {
                event.preventDefault();
                openMenu({ x: event.clientX, y: event.clientY }, canvasMenu(commands));
              }}
            >
              <ZoomControls />
            </GraphCanvas>
          </ArrowSignContext>
        </ExpandContext>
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
            {hasLines
              ? 'Its lines are hidden by what is chosen above.'
              : 'No line leads to this concept yet: right-click it to draw one.'}
          </p>
        )}
      </div>
    </div>
  );
}

/** The same placement when everything was put down where it was. */
function movedTo(placement: Placement, moved: readonly ExploredNode[]): Placement {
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
