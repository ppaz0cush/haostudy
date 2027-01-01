import { useState, type DragEvent } from 'react';

/** Puts the rows of a list into another order by dragging them. Only a line shows where the row would go, so nothing moves under the pointer. */
export function useRowDrag(ids: readonly string[], onReorder: (ids: string[]) => void) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [target, setTarget] = useState<{ id: string; isBehind: boolean } | null>(null);
  const end = () => {
    setDraggedId(null);
    setTarget(null);
  };

  return {
    /** For what is dragged: the row itself, or a handle in it. */
    handleFor: (id: string) => ({
      draggable: true,
      onDragStart: (event: DragEvent) => {
        event.dataTransfer.effectAllowed = 'move';
        setDraggedId(id);
      },
      onDragEnd: end,
    }),
    /** For the whole row. */
    rowFor: (id: string) => ({
      onDragOver: (event: DragEvent) => {
        if (!draggedId) return;
        event.preventDefault();
        const { top, height } = event.currentTarget.getBoundingClientRect();
        const isBehind = event.clientY > top + height / 2;
        if (target?.id !== id || target.isBehind !== isBehind) setTarget({ id, isBehind });
      },
      onDrop: (event: DragEvent) => {
        if (!draggedId || !target) return;
        event.preventDefault();
        if (target.id !== draggedId) {
          const others = ids.filter((other) => other !== draggedId);
          const at = others.indexOf(target.id) + (target.isBehind ? 1 : 0);
          onReorder(others.toSpliced(at, 0, draggedId));
        }
        end();
      },
    }),
    /** The look of a row, which has to be `relative`. */
    lookOf: (id: string): string => {
      if (id === draggedId) return 'opacity-50';
      if (id !== target?.id) return '';
      return target.isBehind
        ? 'after:absolute after:inset-x-1 after:-bottom-px after:h-0.5 after:rounded-full after:bg-accent'
        : 'before:absolute before:inset-x-1 before:-top-px before:h-0.5 before:rounded-full before:bg-accent';
    },
  };
}
