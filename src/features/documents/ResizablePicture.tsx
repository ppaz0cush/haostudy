import { use, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Id } from '@/domain';
import { DrawingView } from '@/features/drawings';
import { ResizeHandle } from '@/shared/ui/ResizeHandle';
import { TextPlaceContext } from './open-diagram';

interface ResizablePictureProps {
  id: Id;
  caption: string;
  /** Unset for the natural size of the drawing. */
  width: number | undefined;
  /** What the handle is called. */
  label: string;
  onResized: (width: number | undefined) => void;
  /** Instead of opening the canvas on top of the page. */
  onOpen?: () => void;
  /** On top of the picture. */
  children?: ReactNode;
}

/** The picture of a drawing with a handle for its width. */
export function ResizablePicture({
  id,
  caption,
  width,
  label,
  onResized,
  onOpen,
  children,
}: ResizablePictureProps) {
  const pageOf = use(TextPlaceContext)?.ownerId;
  const frame = useRef<HTMLDivElement>(null);
  /** While it is dragged. Each movement would be a change of the text otherwise. */
  const [draggedTo, setDraggedTo] = useState<number | null>(null);
  const [shownWidth, setShownWidth] = useState(0);
  // It is not wider than the text, whatever was chosen, and resizing starts from what is visible.
  const measure = () =>
    setShownWidth((frame.current?.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0);
  useLayoutEffect(measure, [width, draggedTo]);
  return (
    <div
      ref={frame}
      onPointerEnter={measure}
      onFocus={measure}
      // The buttons stand beside a very small picture. On top of it, a click would never reach it.
      className="relative w-fit max-w-full min-w-40"
    >
      <DrawingView
        id={id}
        pageOf={pageOf}
        caption={caption}
        width={draggedTo === null ? width : draggedTo || undefined}
        {...(onOpen && { onOpen })}
      />
      {children}
      <ResizeHandle
        label={label}
        edge="right"
        width={shownWidth}
        min={120}
        max={1200}
        defaultWidth={0}
        onResize={setDraggedTo}
        onResized={(next) => {
          onResized(next || undefined);
          setDraggedTo(null);
        }}
      />
    </div>
  );
}
