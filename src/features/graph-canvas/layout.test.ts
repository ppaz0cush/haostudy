import { describe, expect, it } from 'vitest';
import { forceLayout, type LayoutNode } from '@/domain';
import { borderPoint, edgeGeometry, type ShapedBox } from '@/shared/lib/edge-geometry';

import { layeredLayout } from './layered-layout';

const box = (patch: Partial<ShapedBox> = {}): ShapedBox => ({
  x: 0,
  y: 0,
  width: 100,
  height: 40,
  shape: 'rounded',
  ...patch,
});

describe('edge geometry', () => {
  it('leaves each shape at its outline', () => {
    expect(borderPoint(box(), { x: 500, y: 20 })).toEqual({ x: 100, y: 20 });
    expect(borderPoint(box(), { x: 50, y: 500 })).toEqual({ x: 50, y: 40 });
    const diagonal = { x: 100, y: 40 };
    expect(borderPoint(box({ shape: 'diamond' }), diagonal)).toEqual({ x: 75, y: 30 });
    expect(borderPoint(box({ shape: 'ellipse' }), diagonal).x).toBeCloseTo(85.36, 1);
  });

  it('points the arrow at the target and keeps parallel edges apart', () => {
    const target = box({ x: 300 });
    const straight = edgeGeometry(box(), target, 0, true);
    expect(straight.end).toEqual({ x: 300, y: 20 });
    expect(straight.angle).toBe(0);
    const bent = edgeGeometry(box(), target, 26, true);
    expect(bent.label.y).toBeGreaterThan(straight.label.y + 15);
  });
});

/** A hub with 24 neighbors, some of which are connected to each other. */
const star = () => {
  const nodes: LayoutNode[] = Array.from({ length: 25 }, (_, index) => ({
    id: String(index),
    width: 150,
    height: 42,
  }));
  const links = nodes
    .slice(1)
    .flatMap(({ id }) => [
      { source: '0', target: id },
      ...(Number(id) % 5 === 0 ? [{ source: id, target: String(Number(id) - 1) }] : []),
    ]);
  return { nodes, links };
};

type Layout = ReturnType<typeof forceLayout>;
const overlapsIn = (layout: Layout) => {
  const boxes = [...layout];
  return boxes.flatMap(([id, a], index) =>
    boxes.slice(index + 1).flatMap(([otherId, b]) => {
      const isApart =
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y;
      return isApart ? [] : [`${id} and ${otherId}`];
    }),
  );
};

describe('force layout', () => {
  it('places every node without overlaps', () => {
    const { nodes, links } = star();
    const layout = forceLayout(nodes, links);
    expect(layout.size).toBe(25);
    expect(overlapsIn(layout)).toEqual([]);
  });

  it('finds room for new nodes in the middle of a crowded board', () => {
    const size = { width: 150, height: 42 };
    const board: LayoutNode[] = Array.from({ length: 49 }, (_, index) => ({
      id: String(index),
      ...size,
      x: ((index % 7) - 3) * 190,
      y: (Math.floor(index / 7) - 3) * 80,
      fixed: true,
    }));
    const added = ['a', 'b', 'c', 'd', 'e', 'f'];
    const layout = forceLayout(
      [...board, ...added.map((id) => ({ id, ...size }))],
      added.map((id) => ({ source: '24', target: id })),
    );
    expect(overlapsIn(layout)).toEqual([]);
    for (const { id, x = 0, y = 0 } of board) {
      expect(layout.get(id)).toEqual({ ...size, x: x - 75, y: y - 21 });
    }
  });

  it('ends when boxes are so far away that numbers become imprecise', { timeout: 5000 }, () => {
    const far = { ...box(), x: 1e308, y: 1e308, fixed: true, id: 'far' };
    const others = Array.from({ length: 6 }, (_, index) => ({ ...box(), id: `new-${index}` }));
    const links = others.map(({ id }) => ({ source: 'far', target: id }));
    // Their places are not defined, so they begin around the one that is far away.
    const added = others.map(({ id, width, height }) => ({ id, width, height }));
    expect(forceLayout([far, ...added], links).size).toBe(7);
  });

  it('is deterministic', () => {
    const { nodes, links } = star();
    expect(forceLayout(nodes, links)).toEqual(forceLayout(nodes, links));
  });

  it('does not move fixed nodes when others are added around them', () => {
    const { nodes, links } = star();
    const before = forceLayout(nodes.slice(0, 10), links);
    const after = forceLayout(
      nodes.map((node) => {
        const placed = before.get(node.id);
        return placed
          ? {
              ...node,
              x: placed.x + placed.width / 2,
              y: placed.y + placed.height / 2,
              fixed: true,
            }
          : node;
      }),
      links,
    );
    for (const [id, position] of before) expect(after.get(id)).toEqual(position);
  });
});

describe('layered layout', () => {
  it('puts sources above their targets', async () => {
    const nodes = ['a', 'b', 'c'].map((id) => ({ id, width: 120, height: 40 }));
    const positions = await layeredLayout(nodes, [
      { source: 'a', target: 'b' },
      { source: 'b', target: 'c' },
    ]);
    expect(positions.get('a')!.y).toBeLessThan(positions.get('b')!.y);
    expect(positions.get('b')!.y).toBeLessThan(positions.get('c')!.y);
  });
});
