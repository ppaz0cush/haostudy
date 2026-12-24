import { useState, type DragEvent, type RefObject } from 'react';
import type { Id } from '@/domain';

interface TabDragOptions {
  /** The tabs in the row; null is the built-in one, which stays first. */
  ids: readonly (Id | null)[];
  /** How many of them are in their own place. The current tab can be shown last out of turn. */
  places: number;
  row: RefObject<HTMLElement | null>;
  onMove: (id: Id, behindId: Id | null) => void;
}

/**
 * Moves a tab by dragging it. A line shows where it would go, while the tabs stay where they are:
 * they differ in width, and would jump back and forth under the pointer.
 */
export function useTabDrag({ ids, places, row, onMove }: TabDragOptions) {
  const [drag, setDrag] = useState<{ id: Id; behind: number } | null>(null);
  const from = drag ? ids.indexOf(drag.id) : -1;
  const target = drag && drag.behind !== from && drag.behind !== from - 1 ? drag.behind : null;

  const onDragOver = (event: DragEvent) => {
    if (!drag) return;
    event.preventDefault();
    const passed = [...(row.current?.children ?? [])].findLastIndex((tab) => {
      const { left, width } = tab.getBoundingClientRect();
      return event.clientX > left + width / 2;
    });
    const behind = Math.max(0, Math.min(passed, places - 1));
    if (behind !== drag.behind) setDrag({ ...drag, behind });
  };
  const onDrop = (event: DragEvent) => {
    if (!drag) return;
    event.preventDefault();
    setDrag(null);
    if (target !== null) onMove(drag.id, ids[target] ?? null);
  };

  return {
    draggedId: drag?.id,
    /** Position of the tab behind which the dragged one would go. */
    target,
    dropZone: { onDragOver, onDrop },
    handleFor: (id: Id | null, position: number) =>
      id === null
        ? {}
        : {
            draggable: true,
            onDragStart: (event: DragEvent) => {
              event.dataTransfer.effectAllowed = 'move';
              setDrag({ id, behind: position });
            },
            onDragEnd: () => setDrag(null),
          },
  };
}
