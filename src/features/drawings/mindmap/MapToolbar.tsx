import { useReactFlow } from '@xyflow/react';
import { ListTree, Maximize, Redo2, Undo2, Waypoints } from 'lucide-react';
import { useStore } from 'zustand';
import { LINE_WORDS } from '@/shared/config/space';
import { SHORTCUTS } from '@/shared/shortcuts';
import { Button, IconButton } from '@/shared/ui/Button';
import type { MapEditing } from './editing';
import { FIT } from './fit';

const KEYS = [
  ['Tab', 'below'],
  ['Enter', 'beside'],
  ['F2', 'edit'],
  ['Space', 'fold'],
  ['Double-click', 'anywhere'],
  ['Drag', 'to a place or branch'],
] as const;

interface MapToolbarProps {
  editing: MapEditing;
  isReadOnly: boolean;
  /** Whether concepts have connections here. */
  hasConnections: boolean;
  /** The keys are for the map again. */
  onDone: () => void;
}

/** In the corner of the canvas, and the most important keys at its lower edge. */
export function MapToolbar({ editing, isReadOnly, hasConnections, onDone }: MapToolbarProps) {
  const flow = useReactFlow();
  const isFree = useStore(editing.store, ({ map }) => Boolean(map.isFree));
  const hidesConnections = useStore(editing.store, ({ map }) => Boolean(map.hidesConnections));
  const isConnecting = useStore(editing.store, ({ connectingFrom }) => connectingFrom !== null);
  const hint = isConnecting ? (
    <span className="text-fg">Click the branch to connect with. Esc cancels.</span>
  ) : (
    KEYS.map(([key, what]) => (
      <span key={key}>
        <kbd className="font-mono text-fg">{key}</kbd> {what}
      </span>
    ))
  );
  const then = (action: () => void) => () => {
    action();
    onDone();
  };
  return (
    <>
      <div className="absolute top-3 right-3 z-10 flex items-center gap-0.5 rounded-lg bg-raised p-1 shadow-popup">
        {!isReadOnly && (
          <>
            <Button
              size="sm"
              variant="ghost"
              icon={ListTree}
              disabled={!isFree}
              title="Arrange everything neatly again"
              onClick={then(editing.sort)}
            >
              Sort
            </Button>
            {hasConnections && (
              <IconButton
                size="sm"
                icon={Waypoints}
                label={`${LINE_WORDS.title} between concepts`}
                active={!hidesConnections}
                onClick={then(editing.toggleConnections)}
              />
            )}
            <IconButton
              size="sm"
              icon={Undo2}
              label="Undo"
              shortcut={SHORTCUTS.undo.keys}
              onClick={then(editing.undo)}
            />
            <IconButton
              size="sm"
              icon={Redo2}
              label="Redo"
              shortcut={SHORTCUTS.redo.keys}
              onClick={then(editing.redo)}
            />
          </>
        )}
        <IconButton
          size="sm"
          icon={Maximize}
          label="Fit to screen"
          onClick={then(() => void flow.fitView({ ...FIT, duration: 200 }))}
        />
      </div>
      {!isReadOnly && (
        <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center">
          <div className="flex h-7 flex-wrap items-center justify-center gap-x-4 overflow-hidden rounded-lg bg-raised px-3 leading-7 text-fg-muted shadow-popup">
            {hint}
          </div>
        </div>
      )}
    </>
  );
}
