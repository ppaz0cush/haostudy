type Size = { width: number; height: number };
type Point = { x: number; y: number };
type Box = Point & Size;

const GAP = 28;
/** How far apart the places are that are tried. */
const STEP = 14;
/** Nobody would look for it further away. Then it covers something. */
const FARTHEST = 500 * STEP;
const DIRECTIONS = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
] as const;

/** The area that contains all of these. */
export function around(boxes: readonly Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
}

/**
 * Where the center of a new node goes when it should be at `wanted`, but must not cover anything: the nearest place
 * with some distance to all others, in line with the wanted one if possible.
 */
export function findFreeCenter(others: readonly Box[], wanted: Point, size: Size): Point {
  const isFree = ({ x, y }: Point) =>
    others.every(
      (other) =>
        Math.abs(other.x + other.width / 2 - x) >= (other.width + size.width) / 2 + GAP ||
        Math.abs(other.y + other.height / 2 - y) >= (other.height + size.height) / 2 + GAP,
    );
  for (let distance = 0; distance <= FARTHEST; distance += STEP) {
    for (const [right, down] of DIRECTIONS) {
      const place = { x: wanted.x + right * distance, y: wanted.y + down * distance };
      if (isFree(place)) return place;
    }
  }
  return wanted;
}
