import { arrowsAt, connectedBy } from './arrows';
import { isShape } from './elements';
import { cross, minus } from './ends';
import { middleOf, type Element, type Point, type Scene } from './scene';

type Side = 'width' | 'height';

/** An arrow, seen from a shape that it connects with another one. */
interface Lane {
  arrow: Element;
  other: Element;
}

/** Between the words of arrows that lie beside each other. */
const SPACE = { width: 16, height: 8 };
const NARROWEST = 24;
/** Further out than this part of the way from the middle to the edge, an arrow looks as if it missed the shape. */
const FARTHEST = 0.8;

const lanesOf = (scene: Scene, id: string): Lane[] =>
  arrowsAt(scene, id).flatMap((arrow) => {
    const other = scene.get(connectedBy(arrow).find((end) => end !== id) ?? '');
    return other ? [{ arrow, other }] : [];
  });

/** Whether two arrows lead to the same shape. All others may point to the middle, because they go different ways. */
const isCrowded = (lanes: readonly Lane[]): boolean =>
  new Set(lanes.map(({ other }) => other)).size < lanes.length;

/** Where the arrows lie beside each other, so that no words cover others. */
function placesOf(scene: Scene, lanes: readonly Lane[], side: Side): number[] {
  let end = 0;
  return lanes.map(({ arrow }) => {
    const size = Math.max(NARROWEST, (scene.wordsOf(arrow.id)?.[side] ?? 0) + SPACE[side]);
    end += size;
    return end - size / 2;
  });
}

/** Makes these shapes so wide, or so high, that all arrows have room beside each other. */
export function makeRoom(scene: Scene, ids: readonly string[], side: Side): void {
  for (const shape of ids.map((id) => scene.get(id)!).filter(isShape)) {
    const lanes = lanesOf(scene, shape.id);
    /** The first arrow between two shapes decides which one comes first. */
    const isAfter = ({ other }: Lane) =>
      connectedBy(lanes.find((lane) => lane.other === other)!.arrow)[0] === shape.id;
    for (const group of [lanes.filter(isAfter), lanes.filter((lane) => !isAfter(lane))]) {
      if (!isCrowded(group)) continue;
      const places = placesOf(scene, group, side);
      const needed = Math.ceil((places.at(-1)! - places[0]!) / FARTHEST);
      scene.change(shape.id, { [side]: Math.max(scene.get(shape.id)![side], needed) });
    }
  }
}

/** Lets these arrows lie beside others that go the same way. Those that are not mentioned stay where they are. */
export function spread(scene: Scene, ids: readonly string[]): void {
  const spreading = new Set(ids);
  const shapes = new Set(ids.flatMap((id) => connectedBy(scene.get(id)!)));
  for (const shape of [...shapes].map((id) => scene.get(id)!)) {
    for (const [direction, lanes] of bySide(shape, lanesOf(scene, shape.id))) {
      const side = direction[0] === 0 ? 'width' : 'height';
      const places = isCrowded(lanes) ? placesOf(scene, lanes, side) : lanes.map(() => 0);
      const staying = places.filter((_, index) => !spreading.has(lanes[index]!.arrow.id));
      const outer = staying.length > 0 ? staying : places;
      const middle = (outer[0]! + outer.at(-1)!) / 2;
      lanes.forEach(({ arrow: { id } }, index) => {
        const arrow = scene.get(id)!;
        if (!spreading.has(id) || arrow.elbowed) return;
        const place = places[index]! - middle;
        const beside: Point = side === 'width' ? [place, 0] : [0, place];
        const focus = cross(direction, beside) / (shape[side] / 2);
        const end = arrow.startBinding!.elementId === shape.id ? 'startBinding' : 'endBinding';
        scene.change(id, {
          [end]: { ...arrow[end]!, focus: Math.max(-FARTHEST, Math.min(FARTHEST, focus)) },
        });
      });
    }
  }
}

/** The arrows on each side of a shape, sorted by where they lead, so that they do not cross. */
function bySide(shape: Element, lanes: readonly Lane[]): [direction: Point, lanes: Lane[]][] {
  const middle = middleOf(shape);
  const directionTo = (other: Element): Point => {
    const [right, down] = minus(middleOf(other), middle);
    const isUpright =
      Math.abs(down) / (other.height + shape.height) >
      Math.abs(right) / (other.width + shape.width);
    return isUpright ? [0, Math.sign(down)] : [Math.sign(right), 0];
  };
  const sides = Map.groupBy(lanes, ({ other }) => directionTo(other).join());
  return [...sides.values()].map((group) => {
    const direction = directionTo(group[0]!.other);
    const axis = direction[0] === 0 ? 0 : 1;
    const sorted = group.toSorted(
      (one, two) => middleOf(one.other)[axis] - middleOf(two.other)[axis],
    );
    return [direction, sorted];
  });
}
