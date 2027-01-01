import { useRef } from 'react';
import { cn } from '../lib/cn';

interface ResizeHandleProps {
  label: string;
  width: number;
  min: number;
  max: number;
  defaultWidth: number;
  /** Which edge of the resized panel the handle sits on. */
  edge: 'left' | 'right';
  /** With every movement of the pointer. */
  onResize: (width: number) => void;
  /** Once, when it is finished. For what should not be stored with every movement. */
  onResized?: (width: number) => void;
}

/** Drag, use arrow keys, or double-click to restore the default width. */
export function ResizeHandle({
  label,
  width,
  min,
  max,
  defaultWidth,
  edge,
  onResize,
  onResized,
}: ResizeHandleProps) {
  const drag = useRef<{ x: number; width: number; latest: number | null } | null>(null);
  const clamp = (value: number) => Math.round(Math.max(min, Math.min(max, value)));
  const direction = edge === 'right' ? 1 : -1;
  const finish = () => {
    const { latest = null } = drag.current ?? {};
    drag.current = null;
    if (latest !== null) onResized?.(latest);
  };
  const resizeTo = (next: number) => {
    onResize(next);
    onResized?.(next);
  };
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, width, latest: null };
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        const next = clamp(drag.current.width + (event.clientX - drag.current.x) * direction);
        drag.current.latest = next;
        onResize(next);
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onDoubleClick={() => resizeTo(defaultWidth)}
      onKeyDown={(event) => {
        // The page may use the arrow keys, too, for example to move something in a drawing.
        if (event.key.startsWith('Arrow')) event.preventDefault();
        const step = { ArrowLeft: -16, ArrowRight: 16 }[event.key];
        if (step) resizeTo(clamp(width + step * direction));
      }}
      className={cn(
        'absolute top-0 bottom-0 z-10 w-1 cursor-col-resize outline-none hover:bg-accent focus-visible:bg-accent',
        edge === 'right' ? '-right-0.5' : '-left-0.5',
      )}
    />
  );
}
