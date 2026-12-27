import { endAt, fixedEnd, minus, plus, rightAngled, turn } from './ends';
import { around, middleOf, type Area, type Element, type Point, type Scene } from './scene';

const ENDS = ['startBinding', 'endBinding'] as const;
type End = (typeof ENDS)[number];

/** How far an arrow ends from what it connects. */
const GAP = 5;
/** Excalidraw computes both ends from each other, and with each round they change less. */
const ROUNDS = 4;

const aroundPoints = (points: readonly Point[]): Area =>
  around(points.map(([x, y]) => ({ x, y, width: 0, height: 0 })));

/** The shapes at its two ends, or at one of them. */
export const connectedBy = ({ startBinding, endBinding }: Element): string[] =>
  [startBinding, endBinding].flatMap((binding) => (binding ? [binding.elementId] : []));

/** All arrows with an end at this shape. */
export const arrowsAt = (scene: Scene, id: string): Element[] =>
  (scene.get(id)?.boundElements ?? []).flatMap(({ id: other, type }) => {
    const arrow = type === 'arrow' && scene.get(other);
    return arrow && connectedBy(arrow).includes(id) ? [arrow] : [];
  });

/** Lets an arrow begin or end at another shape. Both know each other, so that they move together. */
export function connect(scene: Scene, id: string, end: End, shapeId: string): void {
  const before = scene.get(id)![end]?.elementId;
  scene.change(id, {
    [end]: { elementId: shapeId, focus: 0, gap: GAP },
    // The way around something else makes no sense to another shape.
    points: [[0, 0], scene.get(id)!.points!.at(-1)!],
    elbowed: false,
  });
  if (before) release(scene, id, before);
  const { boundElements } = scene.get(shapeId)!;
  if (boundElements?.some((bound) => bound.id === id)) return;
  scene.change(shapeId, { boundElements: [...(boundElements ?? []), { id, type: 'arrow' }] });
}

/** A shape forgets an arrow that does not touch it any more. */
export function release(scene: Scene, id: string, shapeId: string): void {
  const arrow = scene.get(id);
  if (arrow && connectedBy(arrow).includes(shapeId)) return;
  const bound = scene.get(shapeId)?.boundElements;
  if (bound) scene.change(shapeId, { boundElements: bound.filter((other) => other.id !== id) });
}

/** The points of an arrow in the drawing. An arrow by hand can be turned. */
export function pointsOf({ x, y, angle, points = [] }: Element): Point[] {
  const places = points.map((point): Point => [x + point[0], y + point[1]]);
  if (!angle) return places;
  const middle = middleOf(aroundPoints(places));
  return places.map((place) => plus(turn(minus(place, middle), angle), middle));
}

/** Lets the ends of an arrow touch what it connects. */
export function reachEnds(scene: Scene, id: string): void {
  const arrow = scene.get(id)!;
  const shapes = ENDS.map((end) => scene.get(arrow[end]?.elementId ?? ''));
  if (!shapes.some(Boolean)) return;
  const way = arrow.elbowed ? betweenSides(arrow, shapes) : betweenShapes(scene, arrow, shapes);
  const start = way[0]!;
  const { width, height } = aroundPoints(way);
  scene.change(id, {
    x: start[0],
    y: start[1],
    width,
    height,
    angle: 0,
    points: way.map((point) => minus(point, start)),
    ...(arrow.elbowed && { fixedSegments: null, startIsSpecial: null, endIsSpecial: null }),
  });
}

/** An arrow belongs to a frame when both of its ends do, so that it is moved and copied with the frame. */
export function enterFrame(scene: Scene, id: string): void {
  const frames = connectedBy(scene.get(id)!).map((shape) => scene.get(shape)?.frameId ?? null);
  const [start, end] = frames;
  if (start === undefined || end === undefined) return;
  if (start === end) scene.change(id, { frameId: start });
  else if (!frames.includes(scene.get(id)!.frameId)) scene.change(id, { frameId: null });
}

function betweenShapes(
  scene: Scene,
  arrow: Element,
  shapes: readonly (Element | undefined)[],
): Point[] {
  const way = pointsOf(arrow);
  const last = way.length - 1;
  const isStraight = last === 1;
  if (isStraight && shapes[0] && shapes[1]) way.splice(0, 2, ...shapes.map((it) => middleOf(it!)));
  for (let round = 0; round < (isStraight ? ROUNDS : 1); round++) {
    ENDS.forEach((end, index) => {
      const shape = shapes[index];
      if (!shape || (!isStraight && !scene.isMoved(shape.id))) return;
      const [place, neighbor] = index === 0 ? [0, 1] : [last, last - 1];
      way[place] = endAt(shape, arrow[end]!, way[neighbor]!);
    });
  }
  return way;
}

const MIDDLE_OF_SIDE: Point = [1, 0.5];

function betweenSides(arrow: Element, shapes: readonly (Element | undefined)[]): Point[] {
  const way = pointsOf(arrow);
  const sides = ENDS.map((end) => arrow[end]?.fixedPoint ?? MIDDLE_OF_SIDE);
  const [start, end] = shapes.map((shape, index) =>
    shape ? fixedEnd(shape, sides[index]!) : way.at(-index)!,
  );
  return rightAngled(start!, end!, sides[0]!, sides[1]!);
}
