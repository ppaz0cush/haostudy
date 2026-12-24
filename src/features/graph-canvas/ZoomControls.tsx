import { useReactFlow, useViewportStore } from '@xyflow/react';
import { Map as MapIcon, Maximize, Minus, Plus } from 'lucide-react';
import { setPreferences, usePreferences } from '@/shared/preferences';
import { SHORTCUTS } from '@/shared/shortcuts';
import { IconButton } from '@/shared/ui/Button';

export const FIT_VIEW = { padding: 40, maxZoom: 1.1, duration: 220 } as const;

export function ZoomControls() {
  const { zoomIn, zoomOut, zoomTo, fitView } = useReactFlow();
  const zoom = useViewportStore((state) => state.transform[2]);
  const minimap = usePreferences((state) => state.boardMinimap);
  return (
    <div className="absolute bottom-3 left-3 z-10 flex items-center rounded-lg bg-raised p-0.5 shadow-popup">
      <IconButton
        icon={Minus}
        size="sm"
        label="Zoom out"
        onClick={() => void zoomOut({ duration: 120 })}
      />
      <button
        type="button"
        title="Reset zoom to 100%"
        onClick={() => void zoomTo(1, { duration: 160 })}
        className="w-11 text-center text-xs text-fg-muted tabular-nums hover:text-fg"
      >
        {Math.round(zoom * 100)}%
      </button>
      <IconButton
        icon={Plus}
        size="sm"
        label="Zoom in"
        onClick={() => void zoomIn({ duration: 120 })}
      />
      <IconButton
        icon={Maximize}
        size="sm"
        label="Fit to screen"
        shortcut={SHORTCUTS.boardFit.keys}
        onClick={() => void fitView(FIT_VIEW)}
      />
      <IconButton
        icon={MapIcon}
        size="sm"
        label="Overview map"
        active={minimap}
        onClick={() => setPreferences({ boardMinimap: !minimap })}
      />
    </div>
  );
}
