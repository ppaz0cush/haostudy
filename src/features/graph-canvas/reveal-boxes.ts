import { getViewportForBounds, type ReactFlowInstance } from '@xyflow/react';
import type { Box } from './geometry';
import type { ConceptNode, RelationshipEdge } from './types';
import { FIT_VIEW } from './fit-view';

type Flow = ReactFlowInstance<ConceptNode, RelationshipEdge>;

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

const paneRect = () => document.querySelector('.react-flow')?.getBoundingClientRect();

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

/** Moves the canvas only when needed so that all boxes are visible. It never zooms in. */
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
  const zoom = flow.getZoom();
  const fits = bounds.width * zoom < pane.width - 80 && bounds.height * zoom < pane.height - 80;
  if (fits) {
    const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    void flow.setCenter(center.x, center.y, { zoom, duration: FIT_VIEW.duration });
  } else {
    void flow.fitBounds(bounds, { padding: 0.12, duration: FIT_VIEW.duration });
  }
}
