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
  onResize: (width: number) => void;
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
}: ResizeHandleProps) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  const clamp = (value: number) => Math.round(Math.max(min, Math.min(max, value)));
  const direction = edge === 'right' ? 1 : -1;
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
        drag.current = { x: event.clientX, width };
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        onResize(clamp(drag.current.width + (event.clientX - drag.current.x) * direction));
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onDoubleClick={() => onResize(defaultWidth)}
      onKeyDown={(event) => {
        // The page may use the arrow keys, too, for example to move concepts on a board.
        if (event.key.startsWith('Arrow')) event.preventDefault();
        const step = { ArrowLeft: -16, ArrowRight: 16 }[event.key];
        if (step) onResize(clamp(width + step * direction));
      }}
      className={cn(
        'absolute top-0 bottom-0 z-10 w-1 cursor-col-resize outline-none hover:bg-accent focus-visible:bg-accent',
        edge === 'right' ? '-right-0.5' : '-left-0.5',
      )}
    />
  );
}
