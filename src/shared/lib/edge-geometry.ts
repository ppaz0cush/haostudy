import type { NodeShape } from '@/domain';

export interface Point {
  x: number;
  y: number;
}

export interface Box extends Point {
  width: number;
  height: number;
}

export type ShapedBox = Box & { shape: NodeShape };

export const centerOf = (box: Box): Point => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

/** Where the line from the middle of a node towards `target` leaves its outline. */
export function borderPoint(box: ShapedBox, target: Point): Point {
  const center = centerOf(box);
  const dx = target.x - center.x;
  const dy = target.y - center.y;
  if (dx === 0 && dy === 0) return center;
  const halfWidth = box.width / 2;
  const halfHeight = box.height / 2;
  const relativeX = Math.abs(dx) / halfWidth;
  const relativeY = Math.abs(dy) / halfHeight;
  const scale =
    box.shape === 'ellipse'
      ? 1 / Math.hypot(relativeX, relativeY)
      : box.shape === 'diamond'
        ? 1 / (relativeX + relativeY)
        : 1 / Math.max(relativeX, relativeY);
  return { x: center.x + dx * scale, y: center.y + dy * scale };
}

export interface EdgeGeometry {
  path: string;
  label: Point;
  end: Point;
  /** Direction of the arrow at the end, in degrees. */
  angle: number;
}

const ARROW_GAP = 7;

/**
 * Connects two nodes along the shortest line between their outlines. `bend` moves the middle
 * sideways, so that several connections between the same two nodes stay apart.
 */
export function edgeGeometry(
  source: ShapedBox,
  target: ShapedBox,
  bend: number,
  directed: boolean,
): EdgeGeometry {
  const from = centerOf(source);
  const to = centerOf(target);
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const normal = { x: -(to.y - from.y) / length, y: (to.x - from.x) / length };
  const control = {
    x: (from.x + to.x) / 2 + normal.x * bend * 2,
    y: (from.y + to.y) / 2 + normal.y * bend * 2,
  };
  const start = borderPoint(source, control);
  const end = borderPoint(target, control);
  const direction = Math.atan2(end.y - control.y, end.x - control.x);
  const tip = directed
    ? { x: end.x - Math.cos(direction) * ARROW_GAP, y: end.y - Math.sin(direction) * ARROW_GAP }
    : end;
  return {
    path:
      bend === 0
        ? `M${start.x},${start.y} L${tip.x},${tip.y}`
        : `M${start.x},${start.y} Q${control.x},${control.y} ${tip.x},${tip.y}`,
    label:
      bend === 0
        ? { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
        : {
            x: (start.x + end.x) / 4 + control.x / 2,
            y: (start.y + end.y) / 4 + control.y / 2,
          },
    end,
    angle: (direction * 180) / Math.PI,
  };
}

/** Sideways offsets for parallel connections: 0, or spread evenly around the straight line. */
export const bendFor = (index: number, count: number): number =>
  count === 1 ? 0 : (index - (count - 1) / 2) * 26;

/** Of an arrow that is only drawn, and says nothing about the knowledge. */
export const DRAWN_DASHES = '7 5';
