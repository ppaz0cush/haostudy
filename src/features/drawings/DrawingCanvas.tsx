import type { ReactNode } from 'react';
import { readAttachment } from '@/data';
import { conceptOfLink, type Drawing, type Id } from '@/domain';
import { hrefOf, openConcept } from '@/navigation';
import { IS_NEW } from '@/shared/config/space';
import { useResolvedTheme } from '@/shared/preferences';
import { DrawingHeader } from './DrawingHeader';
import { closeDrawing, noteBusy } from './drawing-session';
import type { DrawingEngine, MapSupport } from './engine';
import { OtherVersion } from './OtherVersion';
import { useSavedDrawing } from './use-saved-drawing';

interface DrawingCanvasProps {
  drawing: Drawing;
  pageOf: Id | null;
  engine: DrawingEngine;
  actions: ReactNode;
  mapSupport: MapSupport | undefined;
}

/** In Tech and Life, a concept opens beside the drawing. Anywhere else, going there would leave the text that the drawing is a part of. */
function follow(link: string, { ctrlKey, metaKey }: { ctrlKey: boolean; metaKey: boolean }): void {
  const conceptId = IS_NEW ? conceptOfLink(link) : null;
  if (conceptId && !ctrlKey && !metaKey) openConcept(conceptId);
  else window.open(hrefOf(link), '_blank', 'noopener');
}

/** Edits a drawing that is reserved for this tab, and saves it while it is being drawn. */
export function DrawingCanvas({
  drawing,
  pageOf,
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
          drawingId={drawing.id}
          pageOf={pageOf}
          content={shown}
          theme={theme}
          readFile={readAttachment}
          onChange={onChange}
          onBusy={noteBusy}
          onWriting={onWriting}
          onClose={closeDrawing}
          mapSupport={mapSupport}
          onLink={follow}
        />
      </div>
    </>
  );
}
