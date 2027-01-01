import { Handle, NodeResizer, Position, useConnectionStore, type NodeProps } from '@xyflow/react';
import { createContext, use, useEffectEvent, useLayoutEffect, useRef } from 'react';
import { useStore } from 'zustand';
import { MIN_NODE_SIZE, type Box } from '@/domain';
import { NodeOutline } from '@/features/graph-canvas';
import { cn } from '@/shared/lib/cn';
import { CornerSigns } from '../nodes/Signs';
import type { GraphEditing } from './editing';
import type { ThingNode } from './nodes';
import { fit, TEXT } from './sizes';

interface ThingActions {
  editing: GraphEditing;
  onResized: (id: string, box: Box) => void;
  onNote: (id: string, anchor: Element, isWriting: boolean) => void;
  onOpened: (id: string) => void;
  /** “@” before anything else is written. */
  onRefer: () => void;
  /** Enter or Tab, which goes on with a connected one. */
  onWritten: (goesOn: boolean) => void;
}
export const ThingActionsContext = createContext<ThingActions | null>(null);

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left];
const FONT = { fontSize: TEXT.size, fontWeight: TEXT.weight, lineHeight: `${TEXT.line}px` };

/** One thing on a knowledge graph. Drag from one of the dots at its sides to draw an arrow. */
export function ThingView({ id, data, selected, isConnectable, width }: NodeProps<ThingNode>) {
  const { onResized, onNote, onOpened } = use(ThingActionsContext)!;
  const isConnecting = useConnectionStore((state) => state.connection.inProgress);
  const { words, shape, color, note, conceptId, isLost, isWriting } = data;
  return (
    <div
      data-tone={color}
      data-testid={`node-${id}`}
      title={isLost ? 'This concept no longer exists' : undefined}
      className={cn(
        'graph-thing relative flex size-full items-center justify-center text-tone-fg',
        selected && 'concept-selected',
      )}
      style={FONT}
    >
      <NodeOutline shape={shape} dashed={isLost} />
      {isWriting ? (
        <Words id={id} />
      ) : (
        <span className="pointer-events-none relative text-center whitespace-pre">{words}</span>
      )}
      <CornerSigns
        name={words}
        note={note}
        conceptId={conceptId}
        onNote={(anchor, isOpenedToWrite) => onNote(id, anchor, isOpenedToWrite)}
        onOpened={() => onOpened(id)}
      />
      {isConnectable && (
        <>
          {SIDES.map((side) => (
            <Handle
              key={side}
              id={side}
              type="source"
              position={side}
              // Never left out: the canvas measures them once, and draws no arrow to a node without any.
              className={cn('concept-handle', isWriting && 'invisible')}
            />
          ))}
          {/* While an arrow is drawn, all of it can be the end. */}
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
      {selected && !isWriting && (
        <NodeResizer
          minWidth={MIN_NODE_SIZE.width}
          minHeight={Math.max(MIN_NODE_SIZE.height, fit(words, width ?? 0, shape).height)}
          lineClassName="concept-resize-line"
          handleClassName="concept-resize-handle"
          onResizeEnd={(_, box) => onResized(id, box)}
        />
      )}
    </div>
  );
}

/** The words while they are written. Everything is saved with each letter, and the node grows with them. */
function Words({ id }: { id: string }) {
  const { editing, onRefer, onWritten } = use(ThingActionsContext)!;
  const text = useStore(editing.store, ({ writing }) => (writing?.id === id ? writing.text : ''));
  const field = useRef<HTMLTextAreaElement>(null);
  const leave = useEffectEvent((left: HTMLTextAreaElement | null) => {
    const isOver = editing.store.getState().writing?.id !== id;
    if (isOver && left && document.activeElement === left) onWritten(false);
  });
  // Before the field is gone. Later, the next key would be too fast, and mean something else on the page.
  useLayoutEffect(() => {
    const own = field.current;
    return () => leave(own);
  }, []);
  return (
    <textarea
      ref={field}
      autoFocus
      rows={1}
      aria-label="Words of the node"
      spellCheck={false}
      className="nodrag nopan nowheel relative field-sizing-content max-h-full w-[calc(100%-16px)] resize-none overflow-hidden bg-transparent text-center outline-none"
      value={text}
      onFocus={({ target }) => target.setSelectionRange(0, target.value.length)}
      onChange={({ target }) => editing.change(target.value)}
      // Going to another window leaves it open, as everywhere in the app.
      onBlur={() => document.hasFocus() && editing.finish()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        const { key, shiftKey, nativeEvent } = event;
        // The rest of the canvas has its own keys.
        event.stopPropagation();
        if (nativeEvent.isComposing) return;
        if (key === 'Escape') editing.cancel();
        else if (key === 'Enter' && !shiftKey) editing.finish();
        else if (key === 'Tab' && !shiftKey) onWritten(true);
        else if (key === '@' && !text) onRefer();
        else return;
        event.preventDefault();
      }}
    />
  );
}
