import type { ReactNode } from 'react';
import { readAttachment } from '@/data';
import type { Drawing } from '@/domain';
import { hrefOf } from '@/navigation';
import { useResolvedTheme } from '@/shared/preferences';
import { DrawingHeader } from './DrawingHeader';
import { closeDrawing, noteBusy } from './drawing-session';
import type { DrawingEngine, MapSupport } from './engine';
import { OtherVersion } from './OtherVersion';
import { useSavedDrawing } from './use-saved-drawing';

interface DrawingCanvasProps {
  drawing: Drawing;
  engine: DrawingEngine;
  actions: ReactNode;
  mapSupport: MapSupport | undefined;
}

/** Edits a drawing that is reserved for this tab, and saves it while it is being drawn. */
export function DrawingCanvas({
  drawing,
  engine: { Editor },
  actions,
  mapSupport,
}: DrawingCanvasProps) {
  const theme = useResolvedTheme();
  const { shown, onChange, onWriting, flush } = useSavedDrawing(drawing);
  return (
    <>
      <DrawingHeader format={drawing.content.format}>
        <OtherVersion drawing={drawing} flush={flush} />
        {actions}
      </DrawingHeader>
      <div className="min-h-0 flex-1">
        <Editor
          content={shown}
          theme={theme}
          readFile={readAttachment}
          onChange={onChange}
          onBusy={noteBusy}
          onWriting={onWriting}
          onClose={closeDrawing}
          mapSupport={mapSupport}
          // Going there would leave the text that the drawing is a part of.
          onLink={(link) => window.open(hrefOf(link), '_blank', 'noopener')}
        />
      </div>
    </>
  );
}
