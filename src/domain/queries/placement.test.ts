import { describe, expect, it } from 'vitest';
import { DEFAULT_NODE_SIZE } from '../entities';
import { findFreeCenter, findFreeSpots } from './placement';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
const size = DEFAULT_NODE_SIZE;
const at = (x: number, y: number): Box => ({ x, y, ...size });
const around = ({ x, y }: { x: number; y: number }): Box =>
  at(x - size.width / 2, y - size.height / 2);

/** How much space is between two boxes. Negative when one covers the other. */
const spaceBetween = (a: Box, b: Box): number =>
  Math.max(a.x - b.x - b.width, b.x - a.x - a.width, a.y - b.y - b.height, b.y - a.y - a.height);
const leastSpace = (boxes: readonly Box[]): number =>
  Math.min(...boxes.flatMap((a, i) => boxes.slice(i + 1).map((b) => spaceBetween(a, b))));

describe('a new concept on a board', () => {
  it('goes where it should be when nothing is there', () => {
    expect(findFreeCenter([], { x: 30, y: 40 }, size)).toEqual({ x: 30, y: 40 });
    expect(findFreeCenter([around({ x: 900, y: 40 })], { x: 30, y: 40 }, size)).toEqual({
      x: 30,
      y: 40,
    });
  });

  it('goes right beneath what is there already, without covering anything', () => {
    const center = findFreeCenter([around({ x: 30, y: 40 })], { x: 30, y: 40 }, size);
    expect(center.x).toBe(30);
    expect(center.y).toBeGreaterThan(40);
    const boxes = [around({ x: 30, y: 40 })];
    for (let count = 0; count < 30; count++) {
      boxes.push(around(findFreeCenter(boxes, { x: 30, y: 40 }, size)));
    }
    expect(leastSpace(boxes)).toBeGreaterThan(10);
    // Close enough to be on the screen.
    expect(Math.max(...boxes.map(({ y }) => Math.abs(y)))).toBeLessThan(1500);
  });
});

describe('several concepts that are added to a board', () => {
  it('stand in rows beneath everything else', () => {
    const present = [at(100, 50), at(-300, 400)];
    const added = findFreeSpots(present, 12).map(({ x, y }) => at(x, y));
    expect(added).toHaveLength(12);
    expect(Math.min(...added.map(({ x }) => x))).toBe(-300);
    expect(leastSpace([...present, ...added])).toBeGreaterThan(10);
    for (const { y } of added) expect(y).toBeGreaterThan(400 + size.height);
  });

  it('begin at the origin of an empty board', () => {
    expect(findFreeSpots([], 1)).toEqual([{ x: 0, y: 0 }]);
  });
});
