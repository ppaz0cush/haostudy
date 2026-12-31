import { useEffect, useEffectEvent, useState } from 'react';

const hasFiles = (event: DragEvent): boolean =>
  event.dataTransfer?.types.includes('Files') ?? false;

/** Files can be dropped anywhere in the window. Returns whether some are above it at the moment. */
export function useDroppedFiles(onDrop: (files: readonly File[]) => void): boolean {
  const [isAbove, setIsAbove] = useState(false);
  const drop = useEffectEvent(onDrop);
  useEffect(() => {
    // The browser would leave the page and open the file otherwise.
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setIsAbove(true);
    };
    const onDragLeave = (event: DragEvent) => {
      if (event.relatedTarget === null) setIsAbove(false);
    };
    const onFiles = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setIsAbove(false);
      drop([...event.dataTransfer!.files]);
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onFiles);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onFiles);
    };
  }, []);
  return isAbove;
}
