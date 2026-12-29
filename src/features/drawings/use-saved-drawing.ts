import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { saveDrawing } from '@/data';
import { isSame, type Drawing, type DrawingContent } from '@/domain';
import { UI } from '@/shared/config/ui-config';
import { useDebouncedCallback } from '@/shared/hooks/use-debounced-callback';
import { collectFiles } from './collect-files';
import type { DrawingDraft } from './engine';

/** Saves a drawing while it is being drawn, and says what the canvas has to show when it was changed somewhere else. */
export function useSavedDrawing({ id, content }: Drawing, onSaved?: () => void) {
  const [shown, setShown] = useState(content);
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
    if (isSame(next, synced.current)) return;
    saveDrawing(id, next, { basedOn: synced.current, newFiles });
    synced.current = next;
    onSaved?.();
  }, UI.drawingSaveDelay);

  /** Whoever leaves an open text writes it over what has arrived meanwhile, or nowhere if it was deleted elsewhere. */
  const isWriting = useRef(false);
  const showOtherContent = (next: DrawingContent) => {
    if (isWriting.current || isSame(next, synced.current)) return;
    // What was drawn last counts, and the other version is put aside.
    const drawnLast = synced.current;
    save.flush();
    if (synced.current !== drawnLast) return;
    synced.current = next;
    knownFiles.current = { ...knownFiles.current, ...next.files };
    setShown(next);
  };
  const takeOver = useEffectEvent(showOtherContent);
  // The canvas has it in the same moment. Otherwise a key could change what was there before, and count as a change of this.
  useLayoutEffect(() => takeOver(content), [content]);

  return {
    shown,
    onChange: save.call,
    flush: save.flush,
    onWriting: (next: boolean) => {
      isWriting.current = next;
      if (!next) showOtherContent(content);
    },
  };
}
