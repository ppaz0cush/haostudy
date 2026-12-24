import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { deleteOtherDrawingVersion, isSame, readAttachment, switchDrawingVersion } from '@/data';
import type { Drawing, DrawingContent } from '@/domain';
import { UI } from '@/shared/config/ui-config';
import { useDebouncedCallback } from '@/shared/hooks/use-debounced-callback';
import { useResolvedTheme } from '@/shared/preferences';
import { Button } from '@/shared/ui/Button';
import { confirm } from '@/shared/ui/overlays';
import { DrawingHeader } from './DrawingHeader';
import { closeDrawing } from './drawing-session';
import type { DrawingDraft, DrawingEngine } from './engine';
import { saveDraft } from './save-draft';

interface DrawingCanvasProps {
  drawing: Drawing;
  engine: DrawingEngine;
  actions: ReactNode;
}

/** Edits a drawing that is reserved for this tab, and saves it while it is being drawn. */
export function DrawingCanvas({
  drawing: { id, content, conflicts },
  engine: { Editor },
  actions,
}: DrawingCanvasProps) {
  const theme = useResolvedTheme();
  const [shown, setShown] = useState({ content, version: 0 });
  /** What the canvas and the stored drawing last had in common. */
  const synced = useRef(content);
  const save = useDebouncedCallback((read: () => DrawingDraft) => {
    synced.current = saveDraft(id, synced.current, read());
  }, UI.drawingSaveDelay);

  const showOtherContent = useEffectEvent((next: DrawingContent) => {
    if (isSame(next, synced.current)) return;
    // What was drawn last counts, and the other version is put aside.
    const drawnLast = synced.current;
    save.flush();
    if (synced.current !== drawnLast) return;
    synced.current = next;
    setShown(({ version }) => ({ content: next, version: version + 1 }));
  });
  useEffect(() => showOtherContent(content), [content]);

  const showOtherVersion = () => {
    save.flush();
    switchDrawingVersion(id);
  };
  const deleteOtherVersion = async () => {
    const confirmed = await confirm({
      title: 'Delete the other version?',
      description: 'The version you see now stays. This cannot be undone.',
      confirmLabel: 'Delete it',
      danger: true,
    });
    if (confirmed) deleteOtherDrawingVersion(id);
  };

  return (
    <>
      <DrawingHeader>
        {conflicts.length > 0 && (
          <div role="status" className="flex items-center gap-2">
            <span className="text-fg-muted">This drawing was also changed somewhere else.</span>
            <Button onClick={showOtherVersion}>Show the other version</Button>
            <Button variant="danger" onClick={() => void deleteOtherVersion()}>
              Delete the other version
            </Button>
          </div>
        )}
        {actions}
      </DrawingHeader>
      <div className="min-h-0 flex-1">
        <Editor
          key={shown.version}
          content={shown.content}
          theme={theme}
          readFile={readAttachment}
          onChange={save.call}
          onClose={closeDrawing}
        />
      </div>
    </>
  );
}
