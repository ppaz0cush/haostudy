import { useState, type ReactNode } from 'react';

/** In pixels from the upper left corner of the canvas. */
export type BarPlace = Readonly<Record<'left' | 'top' | 'right' | 'bottom', number>>;

const GAP = 12;
/** Room for the tools of the canvas along its upper and lower edge. */
const EDGE = { top: 68, bottom: 60, side: 8 };

/** Stands below what is selected, or above when there is no room, and follows it in every frame. So its content must not change with that. */
export function LinkBar({
  box,
  label = 'Link',
  children,
}: {
  box: BarPlace;
  label?: string;
  children: ReactNode;
}) {
  const [room, setRoom] = useState({ width: 0, height: 0, right: 0, bottom: 0 });
  const below = box.bottom + GAP;
  const above = box.top - GAP - room.height;
  const isBelow = below + room.height <= room.bottom - EDGE.bottom || above < EDGE.top;
  return (
    <div
      ref={(bar) => {
        const canvas = bar?.offsetParent;
        if (!bar || !canvas) return;
        const observer = new ResizeObserver(() =>
          setRoom({
            width: bar.offsetWidth,
            height: bar.offsetHeight,
            right: canvas.clientWidth,
            bottom: canvas.clientHeight,
          }),
        );
        observer.observe(bar);
        observer.observe(canvas);
        return () => observer.disconnect();
      }}
      role="toolbar"
      aria-label={label}
      className="absolute z-10 flex w-max max-w-[min(32rem,calc(100%-1rem))] items-center gap-1 rounded-lg bg-raised p-1 shadow-popup"
      style={{
        left: clamp(box.left, EDGE.side, room.right - room.width - EDGE.side),
        top: clamp(isBelow ? below : above, EDGE.top, room.bottom - room.height - EDGE.bottom),
        visibility: room.width === 0 ? 'hidden' : undefined,
      }}
    >
      {children}
    </div>
  );
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
