import type { NodeProps } from '@xyflow/react';
import { createContext, use, useEffectEvent, useLayoutEffect, useRef } from 'react';
import { useStore } from 'zustand';
import { cn } from '@/shared/lib/cn';
import type { MapEditing } from './editing';
import { CornerSigns } from '../nodes/Signs';
import { fontOf, type BranchNode } from './nodes';

interface BranchActions {
  editing: MapEditing;
  toggleFold: (id: string) => void;
  /** Something new leads to a concept or question from the beginning. */
  onRefer: (() => void) | null;
  onNote: (id: string, anchor: Element, isWriting: boolean) => void;
  onOpened: (id: string) => void;
  /** The keys are for the map again. */
  onWritten: () => void;
}
export const BranchActionsContext = createContext<BranchActions | null>(null);

export function BranchView({ id, data }: NodeProps<BranchNode>) {
  const { lines, depth, side, tone, isUntitled, mark, hint, below, isFolded } = data;
  const { toggleFold, onNote, onOpened } = use(BranchActionsContext)!;
  return (
    <div
      data-tone={tone}
      title={hint}
      className={cn(
        'map-node',
        depth === 0 ? 'map-node-center' : depth === 1 ? 'map-node-main' : mark && 'map-node-linked',
        data.isSelected && 'map-node-selected',
        data.isTarget && 'map-node-target',
      )}
      style={fontOf(depth)}
    >
      {mark && <i data-tone={mark} className="map-mark" />}
      <span className={cn('whitespace-pre', isUntitled && 'opacity-60')}>{lines.join('\n')}</span>
      {data.isWriting && <Words id={id} isLinked={mark !== null} />}
      <CornerSigns
        name={lines.join(' ')}
        note={data.note}
        conceptId={data.conceptId}
        onNote={(anchor, isWriting) => onNote(id, anchor, isWriting)}
        onOpened={() => onOpened(id)}
      />
      {depth > 0 && below > 0 && !data.isWriting && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={isFolded ? `Unfold ${below} branches` : 'Fold'}
          aria-expanded={!isFolded}
          title={isFolded ? 'Unfold (Space)' : 'Fold (Space)'}
          className={cn('map-fold nodrag', `map-fold-${side}`, isFolded && 'map-folded')}
          onClick={(event) => {
            event.stopPropagation();
            toggleFold(id);
          }}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          {isFolded ? below : '–'}
        </button>
      )}
    </div>
  );
}

/** The words of a branch while they are written. Everything is saved with each letter. */
function Words({ id, isLinked }: { id: string; isLinked: boolean }) {
  const { editing, onRefer, onWritten } = use(BranchActionsContext)!;
  const text = useStore(editing.store, ({ writing }) => (writing?.id === id ? writing.text : ''));
  const field = useRef<HTMLTextAreaElement>(null);
  const leave = useEffectEvent((left: HTMLTextAreaElement | null) => {
    const isOver = editing.store.getState().writing?.id !== id;
    if (isOver && left && document.activeElement === left) onWritten();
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
      aria-label="Words of the branch"
      className="nodrag nopan nowheel"
      value={text}
      onFocus={({ target }) => target.setSelectionRange(target.value.length, target.value.length)}
      onChange={({ target }) => editing.change(target.value)}
      // Going to another window leaves it open, as everywhere in the app.
      onBlur={() => document.hasFocus() && editing.finish()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        const { key, shiftKey, ctrlKey, metaKey, altKey, nativeEvent } = event;
        if (nativeEvent.isComposing) return event.stopPropagation();
        const isPlain = !ctrlKey && !metaKey && !altKey;
        // The rest of the app has its own keys, also while somebody is writing.
        if (isPlain || ['z', 'y', 'a', 'c', 'x', 'v'].includes(key.toLowerCase())) {
          event.stopPropagation();
        }
        if (key === 'Escape') editing.cancel();
        else if (key === 'Tab' && !shiftKey) editing.finish('child');
        else if (key === 'Enter' && !shiftKey) editing.finish();
        else if (key === '@' && !text && !isLinked && onRefer) onRefer();
        else return;
        event.preventDefault();
        event.stopPropagation();
      }}
    />
  );
}
