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
  /** Steps from the first node. Nodes with a ring are arranged in circles around it. */
  ring?: number;
}

export interface LayoutLink {
  source: string;
  target: string;
}

/**
 * Screens and boxes are wider than high. The simulation works in a space that is squeezed
 * horizontally by this factor, so its round results become wide ones.
 */
const ASPECT = 1.7;
/** Free space around every box, in squeezed units. Leaves room for connections and labels. */
const GAP = { x: 18, y: 26 };
const LINK_LENGTH = 150;

interface Body {
  id: string;
  halfWidth: number;
  halfHeight: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fixed: boolean;
  /** Preferred distance from the center; null when there are no rings. */
  radius: number | null;
}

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
      const strength = a.radius === null ? 0.09 : 0.02;
      const pull = ((distance - LINK_LENGTH) / distance) * strength * heat * (1 / crowding);
      push(a, dx * pull, dy * pull);
      push(b, -dx * pull, -dy * pull);
    }
    for (const body of bodies) {
      if (body.radius === null) {
        push(body, -body.x * 0.006 * heat, -body.y * 0.006 * heat);
      } else {
        const distance = Math.hypot(body.x, body.y) || 1;
        const pull = ((body.radius - distance) / distance) * 0.12 * heat;
        push(body, body.x * pull, body.y * pull);
      }
      if (!body.fixed) {
        body.x += body.vx;
        body.y += body.vy;
      }
      body.vx *= 0.55;
      body.vy *= 0.55;
    }
    if (step > iterations * 0.55) separate(bodies);
  }
  for (let pass = 0; pass < 80 && separate(bodies); pass++);
  freeWedged(bodies);
  return new Map(bodies.map((body) => [body.id, toBox(body)]));
}

/** Moves overlapping boxes apart and leaves everything else where it is. */
export function separateBoxes(boxes: readonly Box[]): Box[] {
  const bodies = boxes.map((box, index) =>
    toBody(
      { id: String(index), width: box.width, height: box.height },
      (box.x + box.width / 2) / ASPECT,
      box.y + box.height / 2,
    ),
  );
  for (let pass = 0; pass < 200 && separate(bodies); pass++);
  return bodies.map(toBox);
}

const toBody = (node: LayoutNode, x: number, y: number, radius: number | null = null): Body => ({
  id: node.id,
  halfWidth: node.width / 2 / ASPECT,
  halfHeight: node.height / 2,
  x,
  y,
  vx: 0,
  vy: 0,
  fixed: node.fixed ?? false,
  radius,
});

const toBox = (body: Body): Box => ({
  x: Math.round((body.x - body.halfWidth) * ASPECT),
  y: Math.round(body.y - body.halfHeight),
  width: Math.round(body.halfWidth * 2 * ASPECT),
  height: body.halfHeight * 2,
});

/** Each ring gets a band around the center that is large enough for all of its nodes. */
function ringRadii(nodes: readonly LayoutNode[]): number[] {
  const area: number[] = [];
  for (const { ring, width, height } of nodes) {
    if (ring === undefined) continue;
    const needed = (width / ASPECT + GAP.x * 2) * (height + GAP.y * 2);
    area[ring] = (area[ring] ?? 0) + needed;
  }
  const radii: number[] = [];
  let used = 0;
  let inner = 0;
  for (let ring = 0; ring < area.length; ring++) {
    used += area[ring] ?? 0;
    const outer = Math.sqrt(used / Math.PI);
    radii.push(ring === 0 ? 0 : Math.max((inner + outer) / 2, radii[ring - 1]! + LINK_LENGTH));
    inner = outer;
  }
  return radii;
}

function placeInitially(nodes: readonly LayoutNode[], links: readonly LayoutLink[]): Body[] {
  const neighbors = new Map<string, string[]>();
  for (const { source, target } of links) {
    neighbors.set(source, [...(neighbors.get(source) ?? []), target]);
    neighbors.set(target, [...(neighbors.get(target) ?? []), source]);
  }
  const radii = ringRadii(nodes);
  const angles = firstRingAngles(nodes, neighbors);
  const placed = new Map<string, Body>();
  const childCount = new Map<string, number>();
  const spread = Math.PI * (3 - Math.sqrt(5)) * 0.45;

  nodes.forEach((node, index) => {
    const radius = node.ring === undefined ? null : radii[node.ring]!;
    if (node.x !== undefined && node.y !== undefined) {
      placed.set(node.id, toBody(node, node.x / ASPECT, node.y, radius));
      return;
    }
    const angle = angles.get(node.id);
    if (angle !== undefined && radius !== null) {
      placed.set(node.id, toBody(node, Math.cos(angle) * radius, Math.sin(angle) * radius, radius));
      return;
    }
    const parent = neighbors.get(node.id)?.find((id) => placed.has(id));
    const origin = parent ? placed.get(parent)! : { x: 0, y: 0 };
    const count = childCount.get(parent ?? '') ?? 0;
    childCount.set(parent ?? '', count + 1);
    // New nodes leave the center first, continuing in the direction of their parent.
    const outward = origin.x || origin.y ? Math.atan2(origin.y, origin.x) : 0;
    const direction = outward + (count % 2 ? 1 : -1) * Math.ceil(count / 2) * spread;
    const distance = index === 0 ? 0 : LINK_LENGTH * (0.9 + 0.12 * (count % 5));
    placed.set(
      node.id,
      toBody(
        node,
        origin.x + Math.cos(direction) * distance,
        origin.y + Math.sin(direction) * distance,
        radius,
      ),
    );
  });
  return [...placed.values()];
}

/** Spreads the first ring evenly, with connected nodes next to each other. */
function firstRingAngles(
  nodes: readonly LayoutNode[],
  neighbors: ReadonlyMap<string, readonly string[]>,
): Map<string, number> {
  const remaining = nodes.filter((node) => node.ring === 1).map((node) => node.id);
  const count = remaining.length;
  const order: string[] = [];
  while (remaining.length > 0) {
    const recent = order.slice(-3);
    const closeness = (id: string) =>
      neighbors.get(id)?.filter((other) => recent.includes(other)).length ?? 0;
    let best = 0;
    remaining.forEach((id, index) => {
      if (closeness(id) > closeness(remaining[best]!)) best = index;
    });
    order.push(...remaining.splice(best, 1));
  }
  return new Map(order.map((id, index) => [id, (index / count) * Math.PI * 2 - Math.PI / 2]));
}

const push = (body: Body, x: number, y: number) => {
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
      const dy = b.y - a.y || 0.01 * (j + 1);
      const distanceSquared = dx * dx + dy * dy;
      const distance = Math.sqrt(distanceSquared);
      const force = Math.min(12, 6400 / distanceSquared) * heat;
      push(a, (-dx / distance) * force, (-dy / distance) * force);
      push(b, (dx / distance) * force, (dy / distance) * force);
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

/** How far apart the places are that are tried for a box, in squeezed units. */
const SEARCH_STEP = 12;
/** Far more than the boxes of any board take up. Without room until there, a box stays where it is. */
const MAX_RINGS = 200;

/**
 * Pushing cannot free a box between fixed ones: each sends it back to the other. It goes to the
 * nearest place with enough room instead.
 */
function freeWedged(bodies: readonly Body[]): void {
  for (const body of bodies) {
    if (body.fixed || hasRoom(body, body, bodies, 0.5)) continue;
    const { x, y } = nearestPlace(body, bodies);
    body.x = x;
    body.y = y;
  }
}

/** Tries places on growing circles. */
function nearestPlace(body: Body, bodies: readonly Body[]): Pick<Body, 'x' | 'y'> {
  for (let ring = 1; ring <= MAX_RINGS; ring++) {
    const count = ring * 6;
    for (let index = 0; index < count; index++) {
      const angle = (index / count) * Math.PI * 2;
      const place = {
        x: body.x + Math.cos(angle) * ring * SEARCH_STEP,
        y: body.y + Math.sin(angle) * ring * SEARCH_STEP,
      };
      if (hasRoom(body, place, bodies)) return place;
    }
  }
  return body;
}

/** Whether the box would keep this share of the usual distance to all others at a place. */
const hasRoom = (
  body: Body,
  { x, y }: Pick<Body, 'x' | 'y'>,
  bodies: readonly Body[],
  share = 1,
): boolean =>
  bodies.every(
    (other) =>
      other === body ||
      Math.abs(other.x - x) >= body.halfWidth + other.halfWidth + GAP.x * share ||
      Math.abs(other.y - y) >= body.halfHeight + other.halfHeight + GAP.y * share,
  );
