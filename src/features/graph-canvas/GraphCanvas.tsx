import './canvas.css';
import {
  Background,
  type Edge,
  type Node,
  ConnectionMode,
  MiniMap,
  ReactFlow,
  SelectionMode,
  useViewportStore,
  type ReactFlowProps,
} from '@xyflow/react';
import { useSameHandlers } from '@/shared/hooks/use-same-actions';
import { cn } from '@/shared/lib/cn';
import { usePreferences } from '@/shared/preferences';
import { FIRST_VIEW } from './fit-view';

const SNAP: [number, number] = [8, 8];
/** Below this zoom, labels are too small to read and only shown for what is selected. */
const LABEL_ZOOM = 0.8;

interface GraphCanvasProps<N extends Node, E extends Edge> extends ReactFlowProps<N, E> {
  /** "hand" drags the canvas, "select" draws a selection. Shift+drag always selects. */
  tool?: 'hand' | 'select';
}

/** The canvas that knowledge graphs and exploring share: look, zoom and pan behavior, background. Whoever uses it says how nodes and arrows look. */
export function GraphCanvas<N extends Node, E extends Edge>({
  tool = 'hand',
  className,
  children,
  ...props
}: GraphCanvasProps<N, E>) {
  // Otherwise each node and arrow would be drawn again whenever whoever uses this is.
  const same = useSameHandlers(props);
  const { boardGrid, boardSnap, boardMinimap } = usePreferences();
  const selecting = tool === 'select';
  const isFar = useViewportStore((state) => state.transform[2] < LABEL_ZOOM);
  return (
    <ReactFlow<N, E>
      minZoom={0.1}
      maxZoom={3}
      fitViewOptions={FIRST_VIEW}
      zoomOnDoubleClick={false}
      panOnDrag={selecting ? [1, 2] : [0, 1, 2]}
      selectionOnDrag={selecting}
      panOnScroll={selecting}
      selectionMode={SelectionMode.Partial}
      multiSelectionKeyCode={['Shift', 'Control', 'Meta']}
      deleteKeyCode={null}
      connectionMode={ConnectionMode.Loose}
      connectionRadius={12}
      snapToGrid={boardSnap}
      snapGrid={SNAP}
      nodeDragThreshold={3}
      paneDragThreshold={2}
      disableKeyboardA11y
      edgesFocusable={false}
      elevateEdgesOnSelect={false}
      // Frames stay behind concepts, also when they are selected. The rest is in canvas.css.
      zIndexMode="manual"
      className={cn('graph-canvas', selecting && 'tool-select', isFar && 'is-far', className)}
      {...same}
    >
      {boardGrid && <Background gap={24} size={1.2} />}
      {boardMinimap && (
        <MiniMap
          pannable
          zoomable
          position="bottom-right"
          className="!bg-panel"
          nodeClassName={({ type }) => `minimap-${type}`}
        />
      )}
      {children}
    </ReactFlow>
  );
}
