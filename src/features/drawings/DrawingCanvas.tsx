import { useEffect, useState, type ReactNode } from 'react';
import { MAX_RECORD_BYTES } from '@/contract';
import { readAttachment } from '@/data';
import { conceptOfLink, type Drawing, type DrawingContent, type Id } from '@/domain';
import { openConcept, tabHrefOf, useFoundWords } from '@/navigation';
import { whenIdle } from '@/shared/lib/when-idle';
import { useResolvedTheme } from '@/shared/preferences';
import { DrawingHeader } from './DrawingHeader';
import { closeDrawing, noteBusy } from './drawing-session';
import type { DrawingEngine } from './engine';
import { OtherVersion } from './OtherVersion';
import { useSavedDrawing } from './use-saved-drawing';

interface DrawingCanvasProps {
  drawing: Drawing;
  pageOf: Id | null;
  engine: DrawingEngine;
  actions: ReactNode;
}

/** A concept opens beside the drawing. */
function follow(link: string, { ctrlKey, metaKey }: { ctrlKey: boolean; metaKey: boolean }): void {
  const conceptId = conceptOfLink(link);
  if (conceptId && !ctrlKey && !metaKey) openConcept(conceptId);
  else window.open(tabHrefOf(link), '_blank', 'noopener');
}

/** Edits a drawing that is reserved for this tab, and saves it while it is being drawn. */
export function DrawingCanvas({
  drawing,
  pageOf,
  engine: { Editor },
  actions,
}: DrawingCanvasProps) {
  const theme = useResolvedTheme();
  const { shown, onChange, onWriting, flush } = useSavedDrawing(drawing);
  const isNearlyFull = useIsNearlyFull(drawing.content);
  const find = useFoundWords();
  return (
    <>
      <DrawingHeader format={drawing.content.format} pageOf={pageOf}>
        {isNearlyFull && (
          <span role="status" className="text-fg-muted">
            This drawing is almost as large as one can be. Go on with a new one soon.
          </span>
        )}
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
          find={find}
          onChange={onChange}
          onBusy={noteBusy}
          onWriting={onWriting}
          onClose={closeDrawing}
          onLink={follow}
        />
      </div>
    </>
  );
}

/** There is time left to go on somewhere else before nothing can be saved any more. */
const NEARLY_FULL = MAX_RECORD_BYTES * 0.8;

/** Counting takes several frames for a large drawing, so it waits until the browser has nothing else to do. */
function useIsNearlyFull(content: DrawingContent): boolean {
  const [isNearlyFull, setNearlyFull] = useState(false);
  useEffect(
    () => whenIdle(() => setNearlyFull(new Blob([JSON.stringify(content)]).size > NEARLY_FULL)),
    [content],
  );
  return isNearlyFull;
}
