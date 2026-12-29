import { DEFAULT_NODE_SIZE, type BoardNode } from '../entities/board';

type Size = Pick<BoardNode, 'width' | 'height'>;
type Point = Pick<BoardNode, 'x' | 'y'>;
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

export const middleOf = ({ x, y, width, height }: Box): Point => ({
  x: x + width / 2,
  y: y + height / 2,
});

/** The left end of the first row beneath everything that is already on the board. */
export const belowAll = (nodes: readonly Box[]): Point =>
  nodes.length === 0
    ? { x: 0, y: 0 }
    : {
        x: Math.min(...nodes.map((node) => node.x)),
        y: Math.max(...nodes.map((node) => node.y + node.height)) + 3 * GAP,
      };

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

/** Positions for new nodes in rows beneath everything that is already on the board. */
export function findFreeSpots(nodes: readonly Box[], count: number): { x: number; y: number }[] {
  const { x: left, y: top } = belowAll(nodes);
  const perRow = 5;
  return Array.from({ length: count }, (_, index) => ({
    x: left + (index % perRow) * (DEFAULT_NODE_SIZE.width + GAP),
    y: top + Math.floor(index / perRow) * (DEFAULT_NODE_SIZE.height + GAP),
  }));
}
