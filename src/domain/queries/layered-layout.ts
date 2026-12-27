import type { BoardNode } from '../entities/board';
import { placeLayers } from './layer-places';
import { assignLayers, newSpot, NODE_GAP, orderedLayers, type Line, type Spot } from './layers';

type Size = Pick<BoardNode, 'width' | 'height'>;
type Point = Pick<BoardNode, 'x' | 'y'>;

interface LayeredNode extends Size {
  id: string;
}

interface LayeredLink {
  source: string;
  target: string;
  /** The words on the line. */
  label: string;
}

const LETTER = 6;
const WIDEST_WORDS = 180;
/** As long as it is no wider, a group that has nothing to do with the others stands beside them. */
const WIDEST_ROW = 900;

interface Block extends Size {
  places: ReadonlyMap<string, Point>;
}

/**
 * Arranges a graph from top to bottom by the direction of its connections. Lines are straight on boards, so it
 * keeps nodes away from those that pass a layer. The result only depends on the input.
 */
export function layeredLayout(
  nodes: readonly LayeredNode[],
  links: readonly LayeredLink[],
): ReadonlyMap<string, Point> {
  const spots = new Map(nodes.map(({ id, width, height }) => [id, newSpot(id, width, height)]));
  const lines = links.flatMap(({ source, target, label }): Line[] => {
    const [from, to] = [spots.get(source), spots.get(target)];
    if (!from || !to || from === to) return [];
    from.ends.push(to);
    to.ends.push(from);
    const words = Math.min(WIDEST_WORDS, label.length * LETTER);
    from.words = Math.max(from.words, words);
    to.words = Math.max(to.words, words);
    return [[from, to, words]];
  });
  const groups = groupsOf([...spots.values()]);
  const blocks = groups
    .filter(({ length }) => length > 1)
    .map((group) => {
      const members = new Set(group);
      return blockOf(
        group,
        lines.filter(([from]) => members.has(from)),
      );
    });
  const alone = nodes
    .filter(({ id }) => spots.get(id)!.ends.length === 0)
    .map(({ id, width, height }) => ({ width, height, places: new Map([[id, { x: 0, y: 0 }]]) }));
  if (alone.length > 0) blocks.push(packed(alone, NODE_GAP));
  return packed(blocks, 2 * NODE_GAP).places;
}

/** Nodes that are connected with each other in some way, each group in the order of the input. */
function groupsOf(spots: readonly Spot[]): Spot[][] {
  const groupOf = new Map<Spot, number>();
  let count = 0;
  for (const start of spots) {
    if (groupOf.has(start)) continue;
    const group = count++;
    const waiting = [start];
    groupOf.set(start, group);
    for (let spot = waiting.pop(); spot; spot = waiting.pop()) {
      for (const end of spot.ends) {
        if (groupOf.has(end)) continue;
        groupOf.set(end, group);
        waiting.push(end);
      }
    }
  }
  const groups = Array.from({ length: count }, (): Spot[] => []);
  for (const spot of spots) groups[groupOf.get(spot)!]!.push(spot);
  return groups;
}

function blockOf(spots: readonly Spot[], lines: readonly Line[]): Block {
  assignLayers(spots, lines);
  placeLayers(orderedLayers(spots, lines));
  const left = Math.min(...spots.map(({ x, width }) => x - width / 2));
  const right = Math.max(...spots.map(({ x, width }) => x + width / 2));
  const bottom = Math.max(...spots.map(({ y, height }) => y + height / 2));
  const places = spots.map(({ id, x, y, width, height }) => {
    return [id!, { x: x - width / 2 - left, y: y - height / 2 }] as const;
  });
  return { width: right - left, height: bottom, places: new Map(places) };
}

/** Side by side as long as there is space, then below. */
function packed(blocks: readonly Block[], gap: number): Block {
  const places = new Map<string, Point>();
  const widest = Math.max(WIDEST_ROW, ...blocks.map(({ width }) => width));
  let [x, y, right, bottom] = [0, 0, 0, 0];
  for (const block of blocks) {
    if (x > 0 && x + block.width > widest) [x, y] = [0, bottom + gap];
    for (const [id, place] of block.places) {
      places.set(id, { x: Math.round(x + place.x), y: Math.round(y + place.y) });
    }
    right = Math.max(right, x + block.width);
    bottom = Math.max(bottom, y + block.height);
    x += block.width + gap;
  }
  return { width: right, height: bottom, places };
}
