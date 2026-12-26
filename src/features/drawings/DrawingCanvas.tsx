import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import {
  deleteDrawingVersion,
  isSame,
  readAttachment,
  saveDrawing,
  switchDrawingVersion,
} from '@/data';
import type { Drawing, DrawingContent } from '@/domain';
import { UI } from '@/shared/config/ui-config';
import { useDebouncedCallback } from '@/shared/hooks/use-debounced-callback';
import { useResolvedTheme } from '@/shared/preferences';
import { Button } from '@/shared/ui/Button';
import { confirm } from '@/shared/ui/overlays';
import { DrawingHeader } from './DrawingHeader';
import { closeDrawing, noteBusy } from './drawing-session';
import type { DrawingDraft, DrawingEngine } from './engine';
import { collectFiles } from './collect-files';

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
  const [otherVersion] = conflicts;
  const [shown, setShown] = useState({ content, version: 0 });
  /** What the canvas and the stored drawing last had in common. */
  const synced = useRef(content);
  /** Undo can bring back an image after its deletion was saved. */
  const knownFiles = useRef(content.files);
  const save = useDebouncedCallback((read: () => DrawingDraft) => {
    const draft = read();
    const { files, newFiles } = collectFiles(draft, knownFiles.current);
    knownFiles.current = { ...knownFiles.current, ...files };
    const { formatVersion, scene, plainText } = draft;
    const next = { format: synced.current.format, formatVersion, scene, files, plainText };
    saveDrawing(id, next, { basedOn: synced.current, newFiles });
    synced.current = next;
  }, UI.drawingSaveDelay);

  const showOtherContent = useEffectEvent((next: DrawingContent) => {
    if (isSame(next, synced.current)) return;
    // What was drawn last counts, and the other version is put aside.
    const drawnLast = synced.current;
    save.flush();
    if (synced.current !== drawnLast) return;
    synced.current = next;
    knownFiles.current = { ...knownFiles.current, ...next.files };
    setShown(({ version }) => ({ content: next, version: version + 1 }));
  });
  useEffect(() => showOtherContent(content), [content]);

  const showOtherVersion = () => {
    save.flush();
    switchDrawingVersion(id);
  };
  const deleteVersion = async (version: DrawingContent) => {
    const confirmed = await confirm({
      title: 'Delete the other version?',
      description: 'The version you see now stays. This cannot be undone.',
      confirmLabel: 'Delete it',
      danger: true,
    });
    if (confirmed) deleteDrawingVersion(id, version);
  };

  return (
    <>
      <DrawingHeader>
        {otherVersion && (
          <div role="status" className="flex items-center gap-2">
            <span className="text-fg-muted">This drawing was also changed somewhere else.</span>
            <Button onClick={showOtherVersion}>Show the other version</Button>
            <Button variant="danger" onClick={() => void deleteVersion(otherVersion)}>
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
          onBusy={noteBusy}
          onClose={closeDrawing}
        />
      </div>
    </>
  );
}
