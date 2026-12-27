import { middleOf, type Binding, type Element, type Point } from './scene';

export const minus = ([x, y]: Point, [left, top]: Point): Point => [x - left, y - top];
export const plus = ([x, y]: Point, [right, down]: Point): Point => [x + right, y + down];
export const cross = ([ax, ay]: Point, [bx, by]: Point): number => ax * by - ay * bx;

export const turn = ([x, y]: Point, angle: number): Point => [
  x * Math.cos(angle) - y * Math.sin(angle),
  x * Math.sin(angle) + y * Math.cos(angle),
];

/**
 * Where an arrow that comes from `neighbor` ends at a shape: what Excalidraw 0.18 computes when the user moves the
 * shape (`updateBoundPoint`), so that nothing jumps when he does.
 */
export function endAt(shape: Element, { focus, gap }: Binding, neighbor: Point): Point {
  const middle = middleOf(shape);
  const half: Point = [shape.width / 2, shape.height / 2];
  // Seen from the middle of the shape, as if it was not turned.
  const start = turn(minus(neighbor, middle), -shape.angle);
  const aim = aimOf(shape.type, half, focus, start);
  const way = minus(aim, start);
  const hits = crossings(shape.type, half, gap, start, way).filter((part) => part > 0);
  const end: Point = hits.length > 1 ? plus(start, [way[0] * hits[0]!, way[1] * hits[0]!]) : aim;
  return plus(turn(end, shape.angle), middle);
}

/** The middle, or for a focus a corner that has come that much nearer to the middle. */
function aimOf(type: string, [a, b]: Point, focus: number, start: Point): Point {
  if (focus === 0) return [0, 0];
  const corners: Point[] =
    type === 'diamond'
      ? [
          [-a, 0],
          [0, -b],
          [a, 0],
          [0, b],
        ]
      : [
          [-a, -b],
          [a, -b],
          [a, b],
          [-a, b],
        ];
  const near = corners.map(([x, y]): Point => [x * Math.abs(focus), y * Math.abs(focus)]);
  const sides = near.map((corner, side) =>
    cross(minus(start, corner), minus(near[(side + 1) % 4]!, corner)),
  );
  const next = focus > 0 ? 1 : 3;
  const seen = sides.findIndex((side, index) => side > 0 && sides[(index + next) % 4]! < 0);
  return near[((seen === -1 ? 3 : seen) + (focus > 0 ? 1 : 0)) % 4]!;
}

/** Which parts of the way lead to the outline of a shape that is wider by the gap on all sides. */
function crossings(type: string, [a, b]: Point, gap: number, start: Point, way: Point): number[] {
  if (type === 'ellipse') {
    const [x, y] = [start[0] / (a + gap), start[1] / (b + gap)];
    const [dx, dy] = [way[0] / (a + gap), way[1] / (b + gap)];
    const square = dx * dx + dy * dy;
    const half = (x * dx + y * dy) / square;
    const root = Math.sqrt(half * half - (x * x + y * y - 1) / square);
    return Number.isNaN(root) ? [] : [-half - root, -half + root];
  }
  const wider = 1 + (gap * Math.hypot(a, b)) / (a * b);
  /** Turns a diamond into a square, so that both are computed in the same way. */
  const toSquare = ([x, y]: Point): Point =>
    type === 'diamond'
      ? [(x / a + y / b) / wider, (x / a - y / b) / wider]
      : [x / (a + gap), y / (b + gap)];
  const [from, step] = [toSquare(start), toSquare(way)];
  const [enter, leave] = [0, 1]
    .filter((axis) => step[axis] !== 0)
    .map((axis) => [(-1 - from[axis]!) / step[axis]!, (1 - from[axis]!) / step[axis]!])
    .reduce(
      ([first, last], [one, other]) => [
        Math.max(first!, Math.min(one!, other!)),
        Math.min(last!, Math.max(one!, other!)),
      ],
      [-Infinity, Infinity],
    );
  return enter! <= leave! ? [enter!, leave!] : [];
}

/** Where an arrow with right angles ends: at the same place of the shape, wherever that is now. */
export function fixedEnd(shape: Element, [right, down]: Point): Point {
  const middle = middleOf(shape);
  const place: Point = [shape.x + right * shape.width, shape.y + down * shape.height];
  return plus(turn(minus(place, middle), shape.angle), middle);
}

/** Whether an arrow leaves a shape to the left or right, and not up or down. */
const isSideways = ([right, down]: Point): boolean =>
  Math.min(right, 1 - right) < Math.min(down, 1 - down);

/** The way with the fewest corners. Excalidraw looks for a better one as soon as the user moves something. */
export function rightAngled(start: Point, end: Point, starts: Point, ends: Point): Point[] {
  if (isSideways(starts) !== isSideways(ends)) {
    return [start, isSideways(starts) ? [end[0], start[1]] : [start[0], end[1]], end];
  }
  const [x, y] = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
  return isSideways(starts)
    ? [start, [x, start[1]], [x, end[1]], end]
    : [start, [start[0], y], [end[0], y], end];
}
