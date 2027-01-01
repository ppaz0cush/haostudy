import { NodeResizer, ViewportPortal, type Node, type NodeProps } from '@xyflow/react';
import { createContext, use } from 'react';
import { MIN_FRAME_SIZE, type Box, type ColorName } from '@/domain';
import { InlineEdit } from '@/shared/ui/InlineEdit';

type FrameData = { title: string; color: ColorName };
/** What is in it has it as its parent, so the position of that is relative to it: see `positionOf`. */
export type FrameNode = Node<FrameData, 'frame'>;

interface FrameActions {
  /** The frame whose title is being written. */
  renamingId: string | null;
  onRename: (id: string, title: string) => void;
  onRenameEnd: () => void;
  onResized: (id: string, box: Box) => void;
}
export const FrameActionsContext = createContext<FrameActions | null>(null);

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

/**
 * A titled area behind nodes. Only its title and its border can be grabbed: inside, everything works as on the empty canvas.
 * These two are in front of arrows, or a line that passes could not be told from the title under it. The background is
 * behind all of them, so it is not a part of the node.
 */
export function FrameView({
  id,
  data,
  selected,
  positionAbsoluteX: x,
  positionAbsoluteY: y,
  width = 0,
  height = 0,
}: NodeProps<FrameNode>) {
  const { renamingId, onRename, onRenameEnd, onResized } = use(FrameActionsContext)!;
  const isRenaming = renamingId === id;
  return (
    <div
      role="group"
      aria-label={`Frame ${data.title}`}
      data-tone={data.color}
      data-testid={`frame-${id}`}
      className="relative size-full"
    >
      <ViewportPortal>
        <div
          data-tone={data.color}
          data-testid={`background-${id}`}
          className="canvas-frame"
          style={{ transform: `translate(${x}px, ${y}px)`, width, height }}
        />
      </ViewportPortal>
      {selected && <div className="canvas-frame-selected absolute inset-0" />}
      {SIDES.map((side) => (
        <div key={side} data-side={side} className="canvas-frame-side frame-handle" />
      ))}
      {isRenaming ? (
        <div className="nodrag nopan pointer-events-auto absolute bottom-full left-0 mb-1 w-64 px-1">
          <InlineEdit
            label="Frame title"
            value={data.title}
            required
            autoFocus
            onCommit={(next) => onRename(id, next)}
            onDone={onRenameEnd}
            className="bg-bg font-medium text-fg"
          />
        </div>
      ) : (
        <div
          title={data.title}
          className="canvas-frame-title frame-handle absolute bottom-full left-0 mb-1 max-w-full truncate px-1 font-medium text-tone-fg"
        >
          {data.title}
        </div>
      )}
      {selected && !isRenaming && (
        <NodeResizer
          minWidth={MIN_FRAME_SIZE.width}
          minHeight={MIN_FRAME_SIZE.height}
          lineClassName="concept-resize-line"
          handleClassName="concept-resize-handle"
          onResizeEnd={(_, box) => onResized(id, box)}
        />
      )}
    </div>
  );
}
