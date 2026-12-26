import { Handle, NodeResizer, Position, useConnectionStore, type NodeProps } from '@xyflow/react';
import { FileText, MessageCircleQuestion, Pin, Plus } from 'lucide-react';
import { useContext } from 'react';
import { heightOfLines, MAX_LINES, MIN_NODE_SIZE, shownLines } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { CanvasActionsContext } from './canvas-actions';
import { NodeOutline } from './NodeOutline';
import type { ConceptNode } from './types';

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left];

/** A concept on a canvas. Drag from one of the dots at its sides to connect it. */
export function ConceptNodeView({ id, data, selected, isConnectable }: NodeProps<ConceptNode>) {
  const { renamingId, onRename, onRenameEnd, onResizeEnd, onExpand, onKeep } =
    useContext(CanvasActionsContext);
  const isConnecting = useConnectionStore((state) => state.connection.inProgress);
  const { isQuestion, title, color, shape, hasDocument, dimmed, isFocus, suggested, more } = data;
  const isRenaming = renamingId === id;

  return (
    <div
      data-tone={color}
      data-testid={`node-${data.conceptId}`}
      className={cn(
        'group/node relative flex size-full items-center justify-center px-2.5 text-tone-fg',
        dimmed && 'opacity-20',
        suggested && 'opacity-85',
        selected && 'concept-selected',
        isFocus && 'concept-focus',
      )}
    >
      <NodeOutline shape={shape} dashed={suggested} />
      {isQuestion && (
        <MessageCircleQuestion size={15} aria-label="Question" className="relative mr-2 shrink-0" />
      )}
      {isRenaming ? (
        <div className="nodrag nopan relative w-full">
          <InlineEdit
            label="Concept name"
            value={title}
            wrap
            required
            autoFocus
            onCommit={(next) => onRename(id, next)}
            onDone={onRenameEnd}
            className="bg-bg text-center font-medium text-fg"
          />
        </div>
      ) : (
        <span
          className={cn(
            'pointer-events-none relative line-clamp-3 min-w-0 leading-tight font-medium break-words whitespace-pre-line',
            !isQuestion && 'text-center',
          )}
          style={{ WebkitLineClamp: isQuestion ? MAX_LINES : Math.max(3, shownLines(title)) }}
        >
          {title}
        </span>
      )}
      {hasDocument && !suggested && (
        <FileText
          size={10}
          aria-label="Has a document"
          className="pointer-events-none absolute right-1 bottom-1 opacity-45"
        />
      )}
      {more !== null && more > 0 && (
        <button
          type="button"
          title={`Show ${more} more connected concepts`}
          onClick={(event) => {
            event.stopPropagation();
            onExpand(data.conceptId);
          }}
          onDoubleClick={(event) => event.stopPropagation()}
          className="nodrag absolute -top-2.5 -right-2.5 z-10 flex h-5 min-w-5 items-center justify-center gap-px rounded-full border border-line-strong bg-raised px-1 text-2xs font-semibold text-fg-muted shadow-sm hover:text-fg"
        >
          <Plus size={9} strokeWidth={3} aria-hidden />
          {more}
        </button>
      )}
      {suggested && onKeep && (
        <button
          type="button"
          title="Keep on this board"
          onClick={(event) => {
            event.stopPropagation();
            onKeep(data.conceptId);
          }}
          onDoubleClick={(event) => event.stopPropagation()}
          className="nodrag absolute -top-2.5 -right-2.5 z-10 hidden size-5.5 items-center justify-center rounded-full bg-accent-solid text-white shadow-sm group-hover/node:flex"
        >
          <Pin size={11} aria-hidden />
        </button>
      )}
      {isConnectable && !isRenaming && (
        <>
          {SIDES.map((side) => (
            <Handle key={side} id={side} type="source" position={side} className="concept-handle" />
          ))}
          {/* While connecting, the whole node accepts the connection. */}
          <Handle
            id="node"
            type="target"
            position={Position.Top}
            isConnectableStart={false}
            className="concept-target"
            style={{ pointerEvents: isConnecting ? 'all' : 'none' }}
          />
        </>
      )}
      {!isConnectable && (
        <>
          <Handle type="source" position={Position.Top} className="concept-anchor" />
          <Handle type="target" position={Position.Top} className="concept-anchor" />
        </>
      )}
      {selected && isConnectable && !isRenaming && (
        <NodeResizer
          minWidth={MIN_NODE_SIZE.width}
          minHeight={Math.max(MIN_NODE_SIZE.height, heightOfLines(title))}
          lineClassName="concept-resize-line"
          handleClassName="concept-resize-handle"
          onResizeEnd={(_, box) => onResizeEnd(id, box)}
        />
      )}
    </div>
  );
}
