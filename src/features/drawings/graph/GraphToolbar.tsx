import { Frame, Hand, MousePointer2, Plus, Redo2, Search, Undo2, Waypoints } from 'lucide-react';
import { setPreferences, usePreferences } from '@/shared/preferences';
import { SHORTCUTS } from '@/shared/shortcuts';
import { Button, IconButton } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';
import type { MenuEntry } from '@/shared/ui/menu-types';

const KEYS = [
  ['Double-click', 'new node'],
  ['Tab', 'connected one'],
  ['Enter', 'edit'],
  ['C', 'make it a concept'],
  ['@', 'point to one'],
  ['M', 'note'],
] as const;

interface GraphToolbarProps {
  onUndo: () => void;
  onRedo: () => void;
  onFind: () => void;
  onAdd: () => void;
  onAddFrame: () => void;
  arrange: readonly MenuEntry[];
}

/** In the corner of the canvas, and the most important keys at its lower edge. */
export function GraphToolbar({
  onUndo,
  onRedo,
  onFind,
  onAdd,
  onAddFrame,
  arrange,
}: GraphToolbarProps) {
  const tool = usePreferences((state) => state.boardTool);
  return (
    <>
      <div className="absolute top-3 right-3 z-10 flex items-center gap-0.5 rounded-lg bg-raised p-1 shadow-popup">
        <IconButton
          size="sm"
          icon={Undo2}
          label="Undo"
          shortcut={SHORTCUTS.undo.keys}
          onClick={onUndo}
        />
        <IconButton
          size="sm"
          icon={Redo2}
          label="Redo"
          shortcut={SHORTCUTS.redo.keys}
          onClick={onRedo}
        />
        <span className="mx-1 h-4 w-px bg-line" />
        <IconButton
          size="sm"
          icon={Hand}
          label="Drag to move the canvas"
          shortcut={SHORTCUTS.graphHand.keys}
          active={tool === 'hand'}
          onClick={() => setPreferences({ boardTool: 'hand' })}
        />
        <IconButton
          size="sm"
          icon={MousePointer2}
          label="Drag to select"
          shortcut={SHORTCUTS.graphSelect.keys}
          active={tool === 'select'}
          onClick={() => setPreferences({ boardTool: 'select' })}
        />
        <span className="mx-1 h-4 w-px bg-line" />
        <IconButton
          size="sm"
          icon={Search}
          label="Find on this graph"
          shortcut="mod+f"
          onClick={onFind}
        />
        <IconButton size="sm" icon={Frame} label="Add frame" shortcut="f" onClick={onAddFrame} />
        <IconButton
          size="sm"
          icon={Waypoints}
          label="Arrange"
          onClick={({ currentTarget }) => openMenu(currentTarget, arrange)}
        />
        <Button size="sm" variant="ghost" icon={Plus} title="New node (N)" onClick={onAdd}>
          Node
        </Button>
      </div>
      <div className="pointer-events-none absolute inset-x-56 bottom-3 flex justify-center">
        <div className="flex h-7 flex-wrap items-center justify-center gap-x-4 overflow-hidden rounded-lg bg-raised px-3 leading-7 text-fg-muted shadow-popup">
          {KEYS.map(([key, what]) => (
            <span key={key}>
              <kbd className="font-mono text-fg">{key}</kbd> {what}
            </span>
          ))}
        </div>
      </div>
    </>
  );
}
