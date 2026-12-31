import { useRef } from 'react';
import { DIVIDER, useReader } from './reading-view';

const STEP = 2;
const set = (value: number) =>
  useReader.setState({ divider: Math.max(DIVIDER.min, Math.min(DIVIDER.max, value)) });

/** Between text and diagram. Can be dragged, moved with the arrow keys, and reset with a double click. */
export function Divider() {
  const divider = useReader((state) => state.divider);
  const isDragging = useRef(false);
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label="Width of the text"
      aria-valuenow={Math.round(divider)}
      aria-valuemin={DIVIDER.min}
      aria-valuemax={DIVIDER.max}
      title="Drag to resize, double click to reset"
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        isDragging.current = true;
      }}
      onPointerMove={(event) => {
        const row = event.currentTarget.parentElement?.getBoundingClientRect();
        if (isDragging.current && row) set(((event.clientX - row.left) / row.width) * 100);
      }}
      onPointerUp={() => {
        isDragging.current = false;
      }}
      onPointerCancel={() => {
        isDragging.current = false;
      }}
      onDoubleClick={() => set(DIVIDER.initial)}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') set(divider - STEP);
        else if (event.key === 'ArrowRight') set(divider + STEP);
        else return;
        event.preventDefault();
      }}
      className="relative z-10 w-px shrink-0 cursor-col-resize bg-line outline-none before:absolute before:inset-y-0 before:-left-1.5 before:w-3 hover:bg-accent focus-visible:bg-accent"
    />
  );
}
