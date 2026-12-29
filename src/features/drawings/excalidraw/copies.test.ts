import { expect, it, vi } from 'vitest';
import { createCopies } from './copies';

interface Element {
  id: string;
  version: number;
  x: number;
  points: number[][];
  link?: string;
}
const element = (id: string): Element => ({ id, version: 1, x: 0, points: [[0, 0]] });

it('copies only what has changed, and keeps the order', () => {
  const copyAll = vi.fn((all: readonly Element[]) => structuredClone(all) as Element[]);
  const copy = createCopies(copyAll);
  const [a, b, c] = [element('a'), element('b'), element('c')];
  const first = copy([a, b, c]);
  expect(first).toEqual([a, b, c]);

  // As the library does it: in place, also deeper inside, with another version.
  b.points[0]![0] = 7;
  b.version++;
  const second = copy([c, b, a]);
  expect(copyAll).toHaveBeenLastCalledWith([b]);
  expect(second).toEqual([c, b, a]);
  expect(second[0]).toBe(first[2]);
  expect(second[2]).toBe(first[0]);
  // What was handed over before stays as it was.
  expect(first[1]).toMatchObject({ version: 1, points: [[0, 0]] });

  // Even without another version, nothing is missed: a property that is new, or has another value.
  a.link = '/concepts/1';
  c.x = 5;
  expect(copy([a, b, c])).toEqual([a, b, c]);
  expect(copy([a])).toEqual([a]);
});
