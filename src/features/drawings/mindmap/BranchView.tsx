import type { NodeProps } from '@xyflow/react';
import { createContext, use } from 'react';
import { useStore } from 'zustand';
import { cn } from '@/shared/lib/cn';
import type { MapEditing } from './editing';
import { fontOf, type BranchNode } from './nodes';

interface BranchActions {
  editing: MapEditing;
  toggleFold: (id: string) => void;
  /** Something new leads to a concept or question from the beginning. */
  onRefer: (() => void) | null;
}
export const BranchActionsContext = createContext<BranchActions | null>(null);

export function BranchView({ id, data }: NodeProps<BranchNode>) {
  const { lines, depth, side, tone, isUntitled, mark, hint, below, isFolded } = data;
  const { toggleFold } = use(BranchActionsContext)!;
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
  const { editing, onRefer } = use(BranchActionsContext)!;
  const text = useStore(editing.store, ({ writing }) => (writing?.id === id ? writing.text : ''));
  return (
    <textarea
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
