import { getViewportForBounds, type ReactFlowInstance } from '@xyflow/react';
import type { Box } from '@/shared/lib/edge-geometry';
import { FIT_VIEW } from './fit-view';

type Flow = Pick<
  ReactFlowInstance,
  'setViewport' | 'getViewport' | 'flowToScreenPosition' | 'fitBounds'
>;

function boundsOf(boxes: readonly Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
}

/** The last one is in front: a drawing can be open over an exploration. */
const paneInFront = () => [...document.querySelectorAll('.react-flow')].at(-1);
const paneRect = () => paneInFront()?.getBoundingClientRect();

/** Shows all boxes at once. Unlike `fitView`, it works before React Flow has drawn them. */
export function fitBoxes(flow: Flow, boxes: readonly Box[]): void {
  const pane = paneRect();
  if (!pane || boxes.length === 0) return;
  const { maxZoom, padding, duration } = FIT_VIEW;
  void flow.setViewport(
    getViewportForBounds(boundsOf(boxes), pane.width, pane.height, 0.1, maxZoom, padding),
    { duration },
  );
}

/** Between what is revealed and the edge of the canvas. */
const MARGIN = 40;

/** How far something from `start` to `end` has to move to be inside. */
const shiftInto = (start: number, end: number, min: number, max: number): number =>
  Math.max(0, min + MARGIN - start) - Math.max(0, end - max + MARGIN);

/** Moves the canvas only when needed so that all boxes are visible, and only as far. It never zooms in. */
export function revealBoxes(flow: Flow, boxes: readonly Box[]): void {
  const pane = paneRect();
  if (!pane || boxes.length === 0) return;
  const bounds = boundsOf(boxes);
  const from = flow.flowToScreenPosition(bounds);
  const to = flow.flowToScreenPosition({
    x: bounds.x + bounds.width,
    y: bounds.y + bounds.height,
  });
  const isVisible =
    from.x >= pane.left && from.y >= pane.top && to.x <= pane.right && to.y <= pane.bottom;
  if (isVisible) return;
  const { x, y, zoom } = flow.getViewport();
  const isSmall =
    to.x - from.x < pane.width - 2 * MARGIN && to.y - from.y < pane.height - 2 * MARGIN;
  if (isSmall) {
    const right = shiftInto(from.x, to.x, pane.left, pane.right);
    const down = shiftInto(from.y, to.y, pane.top, pane.bottom);
    void flow.setViewport({ x: x + right, y: y + down, zoom }, { duration: FIT_VIEW.duration });
  } else {
    void flow.fitBounds(bounds, { padding: 0.12, duration: FIT_VIEW.duration });
  }
}

/** What opens beside the canvas may have to be loaded first. */
const UNTIL_LAID_OUT = 1_500;

/** For what was just opened beside the canvas: its page takes some of the room, and must not cover what it is about. */
export function keepVisible(flow: Flow, box: Box): void {
  const pane = paneInFront();
  if (!pane) return;
  const observer = new ResizeObserver(() => revealBoxes(flow, [box]));
  observer.observe(pane);
  setTimeout(() => observer.disconnect(), UNTIL_LAID_OUT);
}
