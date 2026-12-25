import './canvas.css';
import {
  Background,
  ConnectionMode,
  MiniMap,
  ReactFlow,
  SelectionMode,
  useViewportStore,
  type ReactFlowProps,
} from '@xyflow/react';
import { cn } from '@/shared/lib/cn';
import { usePreferences } from '@/shared/preferences';
import { ConceptNodeView } from './ConceptNodeView';
import { FIRST_VIEW } from './fit-view';
import { RelationshipEdgeView } from './RelationshipEdgeView';
import type { ConceptNode, RelationshipEdge } from './types';

const nodeTypes = { concept: ConceptNodeView };
const edgeTypes = { relationship: RelationshipEdgeView };

const SNAP: [number, number] = [8, 8];
/** Below this zoom, labels are too small to read and only shown for the selected concept. */
const LABEL_ZOOM = 0.8;

interface GraphCanvasProps extends ReactFlowProps<ConceptNode, RelationshipEdge> {
  /** "hand" drags the canvas, "select" draws a selection. Shift+drag always selects. */
  tool?: 'hand' | 'select';
}

/** The canvas shared by boards and exploration: look, zoom and pan behavior, background. */
export function GraphCanvas({ tool = 'hand', className, children, ...props }: GraphCanvasProps) {
  const { boardGrid, boardSnap, boardMinimap } = usePreferences();
  const selecting = tool === 'select';
  const isFar = useViewportStore((state) => state.transform[2] < LABEL_ZOOM);
  return (
    <ReactFlow<ConceptNode, RelationshipEdge>
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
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
      className={cn('graph-canvas', selecting && 'tool-select', isFar && 'is-far', className)}
      {...props}
    >
      {boardGrid && <Background gap={24} size={1.2} />}
      {boardMinimap && <MiniMap pannable zoomable position="bottom-right" className="!bg-panel" />}
      {children}
    </ReactFlow>
  );
}
