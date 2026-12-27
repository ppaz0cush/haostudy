import { describe, expect, it } from 'vitest';
import { suggestNodeSize } from '../entities/board';
import { layeredLayout } from './layered-layout';

type Links = readonly (readonly [source: string, target: string, label?: string])[];

function boxesOf(titles: readonly string[], links: Links) {
  const nodes = titles.map((id) => ({ id, ...suggestNodeSize(id) }));
  const places = layeredLayout(
    nodes,
    links.map(([source, target, label = 'depends on']) => ({ source, target, label })),
  );
  return new Map(nodes.map((node) => [node.id, { ...node, ...places.get(node.id)! }]));
}

type Boxes = ReturnType<typeof boxesOf>;
type Box = Boxes extends Map<string, infer B> ? B : never;

const middle = ({ x, y, width, height }: Box) => ({ x: x + width / 2, y: y + height / 2 });

const covered = (boxes: Boxes) => {
  const all = [...boxes.values()];
  return all.flatMap((a, index) =>
    all
      .slice(index + 1)
      .filter(
        (b) =>
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height,
      )
      .map((b) => [a.id, b.id]),
  );
};

/** Lines that run over a node that they have nothing to do with. */
const runOver = (boxes: Boxes, links: Links) =>
  links.flatMap(([source, target]) => {
    const [from, to] = [middle(boxes.get(source)!), middle(boxes.get(target)!)];
    const points = Array.from({ length: 200 }, (_, step) => ({
      x: from.x + ((to.x - from.x) * step) / 200,
      y: from.y + ((to.y - from.y) * step) / 200,
    }));
    return [...boxes.values()]
      .filter(({ id }) => id !== source && id !== target)
      .filter(({ x, y, width, height }) =>
        points.some((p) => p.x > x && p.x < x + width && p.y > y && p.y < y + height),
      )
      .map(({ id }) => `${source} → ${target} over ${id}`);
  });

const KAFKA: Links = [
  ['Consumer group', 'Consumer', 'consists of'],
  ['Consumer', 'Partition', 'reads from'],
  ['Consumer group', 'Group coordinator', 'is managed by'],
  ['Group coordinator', 'Rebalancing', 'triggers'],
  ['Consumer', 'Heartbeat', 'sends'],
  ['Heartbeat', 'Group coordinator', 'is received by'],
  ['Rebalancing', 'Partition assignment strategy', 'uses'],
  ['Consumer', 'Offset', 'commits'],
  ['Offset', '__consumer_offsets', 'is stored in'],
  ['Consumer lag', 'Offset', 'is measured by'],
  ['Static membership', 'Rebalancing', 'avoids'],
  ['Cân bằng lại các phân vùng khi một consumer rời khỏi nhóm 🎯', 'Rebalancing', 'is a kind of'],
  ['Partition assignment strategy', 'Partition', 'distributes'],
  ['Group coordinator', '__consumer_offsets', 'uses'],
];
const titlesOf = (links: Links) => [...new Set(links.flatMap(([a, b]) => [a, b]))];
const numbered = (count: number, parentOf: (index: number) => number): Links =>
  Array.from({ length: count - 1 }, (_, index) => [`N${parentOf(index + 1)}`, `N${index + 1}`]);

describe('layeredLayout', () => {
  it('leads from top to bottom, and no line runs over a node', () => {
    const boxes = boxesOf(titlesOf(KAFKA), KAFKA);
    for (const [source, target] of KAFKA) {
      expect(boxes.get(source)!.y, `${source} → ${target}`).toBeLessThan(boxes.get(target)!.y);
    }
    expect(covered(boxes)).toEqual([]);
    expect(runOver(boxes, KAFKA)).toEqual([]);
  });

  it.each([
    ['a chain', numbered(40, (index) => index - 1)],
    ['a tree', numbered(40, (index) => Math.floor((index - 1) / 3))],
    ['a star', numbered(40, () => 0)],
    ['many lines', [...numbered(40, (index) => index >> 1), ...numbered(40, (i) => i >> 2)]],
    ['a circle', [...numbered(12, (index) => index - 1), ['N11', 'N0'] as const]],
    ['itself', [['N0', 'N0'] as const, ['N0', 'N1'] as const, ['N1', 'N0'] as const]],
  ])('covers nothing with %s', (_, links) => {
    const boxes = boxesOf(titlesOf(links), links);
    expect(covered(boxes)).toEqual([]);
    expect([...boxes.values()].every(({ x, y }) => x >= 0 && y >= 0)).toBe(true);
  });

  it('leads the way back of a circle past the nodes in between', () => {
    const links: Links = [...numbered(6, (index) => index - 1), ['N5', 'N0']];
    expect(runOver(boxesOf(titlesOf(links), links), links)).toEqual([]);
  });

  it('shows a wide layer in several rows instead of one that nobody can see as a whole', () => {
    const links = numbered(40, () => 0);
    const rows = new Set([...boxesOf(titlesOf(links), links).values()].map(({ y }) => y));
    expect(rows.size).toBeGreaterThan(2);
  });

  it('leaves space for the words of lines that start from the same node', () => {
    const words = 'giao tiếp bất đồng bộ qua';
    const links: Links = [
      ['A', 'B', words],
      ['A', 'C', words],
    ];
    const boxes = boxesOf(['A', 'B', 'C'], links);
    // The words are in the middle of the lines, so half as far apart as the nodes.
    const distance = Math.abs(boxes.get('B')!.x - boxes.get('C')!.x) / 2;
    expect(distance).toBeGreaterThan(words.length * 5.5);
  });

  it('keeps nodes away from the words of a line that passes them', () => {
    const words = 'đọc, có thể chậm hơn một chút';
    const boxes = boxesOf(
      ['A', 'B', 'C'],
      [
        ['A', 'B'],
        ['B', 'C'],
        ['A', 'C', words],
      ],
    );
    const [a, b, c] = ['A', 'B', 'C'].map((id) => middle(boxes.get(id)!));
    const distance = Math.abs((a!.x + c!.x) / 2 - b!.x) - boxes.get('B')!.width / 2;
    expect(distance).toBeGreaterThan((words.length * 5.5) / 2);
  });

  it('keeps a chain straight that leads into a graph', () => {
    const links: Links = [
      ['Browser', 'CDN'],
      ['CDN', 'Load balancer'],
      ['Load balancer', 'Server 1'],
      ['Load balancer', 'Server 2'],
      ['Server 1', 'Cache'],
      ['Server 2', 'Cache'],
      ['Server 1', 'Database'],
      ['Server 2', 'Replica'],
      ['Database', 'Replica'],
    ];
    const boxes = boxesOf(titlesOf(links), links);
    const [browser, cdn, balancer] = titlesOf(links).map((id) => middle(boxes.get(id)!).x);
    expect(Math.abs(browser! - balancer!)).toBeLessThan(2);
    expect(Math.abs(cdn! - balancer!)).toBeLessThan(2);
  });

  it('puts what is not connected beneath the rest, in rows', () => {
    const links: Links = [
      ['A', 'B'],
      ['C', 'D'],
    ];
    const alone = Array.from({ length: 12 }, (_, index) => `Alone ${index}`);
    const boxes = boxesOf(['A', 'B', ...alone, 'C', 'D'], links);
    expect(covered(boxes)).toEqual([]);
    expect(boxes.get('A')!.y).toBe(boxes.get('C')!.y);
    const rows = [...new Set(alone.map((id) => boxes.get(id)!.y))];
    expect(rows.length).toBeLessThan(6);
    expect(Math.min(...rows)).toBeGreaterThan(boxes.get('B')!.y);
  });

  it('gives the same picture every time, also of nothing', () => {
    expect(boxesOf(titlesOf(KAFKA), KAFKA)).toEqual(boxesOf(titlesOf(KAFKA), KAFKA));
    expect(layeredLayout([], []).size).toBe(0);
  });
});
