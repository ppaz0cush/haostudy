import type { BoardNode } from '../entities/board';

type Box = Pick<BoardNode, 'x' | 'y' | 'width' | 'height'>;

export interface LayoutNode {
  id: string;
  width: number;
  height: number;
  /** Starting position (center). New nodes start next to the node they are connected to. */
  x?: number;
  y?: number;
  /** Stays exactly where it is, so that expanding a graph does not move what is already there. */
  fixed?: boolean;
}

export interface LayoutLink {
  source: string;
  target: string;
}

interface Body {
  id: string;
  halfWidth: number;
  halfHeight: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fixed: boolean;
}

const GAP = { x: 26, y: 22 };
const LINK_LENGTH = 190;

/**
 * Arranges a graph by simulating springs between connected nodes and repulsion between all
 * nodes, then separates overlapping boxes. The result only depends on the input: nothing is
 * random, so the same graph always looks the same.
 */
export function forceLayout(
  nodes: readonly LayoutNode[],
  links: readonly LayoutLink[],
  iterations = 260,
): Map<string, Box> {
  const bodies = placeInitially(nodes, links);
  const byId = new Map(bodies.map((body) => [body.id, body]));
  const springs = links.flatMap(({ source, target }) => {
    const a = byId.get(source);
    const b = byId.get(target);
    return a && b && a !== b ? [{ a, b }] : [];
  });
  const degree = new Map<Body, number>();
  for (const { a, b } of springs) {
    degree.set(a, (degree.get(a) ?? 0) + 1);
    degree.set(b, (degree.get(b) ?? 0) + 1);
  }

  for (let step = 0; step < iterations; step++) {
    const heat = (1 - step / iterations) ** 1.2;
    repel(bodies, heat);
    for (const { a, b } of springs) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.hypot(dx, dy) || 1;
      const crowding = Math.sqrt(Math.min(degree.get(a) ?? 1, degree.get(b) ?? 1));
      const pull = ((distance - LINK_LENGTH) / distance) * 0.09 * heat * (1 / crowding);
      move(a, dx * pull, dy * pull);
      move(b, -dx * pull, -dy * pull);
    }
    for (const body of bodies) {
      move(body, -body.x * 0.004 * heat, -body.y * 0.007 * heat);
      if (!body.fixed) {
        body.x += body.vx;
        body.y += body.vy;
      }
      body.vx *= 0.55;
      body.vy *= 0.55;
    }
    if (step > iterations * 0.55) separate(bodies);
  }
  for (let pass = 0; pass < 60 && separate(bodies); pass++);
  return new Map(bodies.map((body) => [body.id, toBox(body)]));
}

/** Moves overlapping boxes apart and leaves everything else where it is. */
export function separateBoxes(boxes: readonly Box[]): Box[] {
  const bodies = boxes.map((box, index) => ({
    id: String(index),
    halfWidth: box.width / 2,
    halfHeight: box.height / 2,
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    vx: 0,
    vy: 0,
    fixed: false,
  }));
  for (let pass = 0; pass < 200 && separate(bodies); pass++);
  return bodies.map(toBox);
}

const toBox = (body: Body): Box => ({
  x: Math.round(body.x - body.halfWidth),
  y: Math.round(body.y - body.halfHeight),
  width: body.halfWidth * 2,
  height: body.halfHeight * 2,
});

function placeInitially(nodes: readonly LayoutNode[], links: readonly LayoutLink[]): Body[] {
  const placed = new Map<string, Body>();
  const neighbors = new Map<string, string[]>();
  for (const { source, target } of links) {
    neighbors.set(source, [...(neighbors.get(source) ?? []), target]);
    neighbors.set(target, [...(neighbors.get(target) ?? []), source]);
  }
  const childCount = new Map<string, number>();
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  nodes.forEach((node, index) => {
    let { x, y } = node;
    if (x === undefined || y === undefined) {
      const parent = neighbors.get(node.id)?.find((id) => placed.has(id));
      const origin = parent ? placed.get(parent)! : { x: 0, y: 0 };
      const count = childCount.get(parent ?? '') ?? 0;
      childCount.set(parent ?? '', count + 1);
      // New nodes leave the center first, continuing in the direction of their parent.
      const outward = origin.x || origin.y ? Math.atan2(origin.y, origin.x) : 0;
      const angle = outward + (count % 2 ? 1 : -1) * Math.ceil(count / 2) * goldenAngle * 0.45;
      const radius = index === 0 ? 0 : LINK_LENGTH * (0.9 + 0.12 * (count % 5));
      x = origin.x + Math.cos(angle) * radius;
      y = origin.y + Math.sin(angle) * radius * 0.72;
    }
    placed.set(node.id, {
      id: node.id,
      halfWidth: node.width / 2,
      halfHeight: node.height / 2,
      x,
      y,
      vx: 0,
      vy: 0,
      fixed: node.fixed ?? false,
    });
  });
  return [...placed.values()];
}

const move = (body: Body, x: number, y: number) => {
  body.vx += x;
  body.vy += y;
};

function repel(bodies: readonly Body[], heat: number): void {
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i]!;
      const b = bodies[j]!;
      if (a.fixed && b.fixed) continue;
      const dx = b.x - a.x || 0.01 * (i + 1);
      // Boxes are wider than high, so vertical neighbors may come closer.
      const dy = (b.y - a.y || 0.01 * (j + 1)) * 1.7;
      const distanceSquared = dx * dx + dy * dy;
      const push = Math.min(14, 7200 / distanceSquared) * heat;
      const distance = Math.sqrt(distanceSquared);
      move(a, (-dx / distance) * push, (-dy / distance) * push * 0.75);
      move(b, (dx / distance) * push, (dy / distance) * push * 0.75);
    }
  }
}

/** Pushes overlapping boxes apart along the shorter way out. Returns whether any overlapped. */
function separate(bodies: readonly Body[]): boolean {
  let overlapped = false;
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i]!;
      const b = bodies[j]!;
      if (a.fixed && b.fixed) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const overlapX = a.halfWidth + b.halfWidth + GAP.x - Math.abs(dx);
      const overlapY = a.halfHeight + b.halfHeight + GAP.y - Math.abs(dy);
      if (overlapX <= 0 || overlapY <= 0) continue;
      overlapped = true;
      const shareA = a.fixed ? 0 : b.fixed ? 1 : 0.5;
      if (overlapY < overlapX) {
        const shift = (dy < 0 ? -1 : 1) * overlapY;
        a.y -= shift * shareA;
        b.y += shift * (1 - shareA);
      } else {
        const shift = (dx < 0 ? -1 : 1) * overlapX;
        a.x -= shift * shareA;
        b.x += shift * (1 - shareA);
      }
    }
  }
  return overlapped;
}
