import type { BoardNode } from '../entities/board';

/** Free space between two nodes of a layer. */
export const NODE_GAP = 36;
/** A layer with more nodes continues below. What is wider cannot be read as a whole on a screen. */
const WIDEST = 1800;
const ORDER_ROUNDS = 8;

/** A node, or the point where a line passes a layer between its two ends. */
export interface Spot extends Pick<BoardNode, 'width' | 'height'> {
  id: string | null;
  layer: number;
  /** Its place in the layer, from the left. */
  index: number;
  /** The middle. */
  x: number;
  y: number;
  /** What it is connected with in the next layers. */
  above: Spot[];
  below: Spot[];
  /** Of a node: the other ends of all its lines. Of a point: the two ends of its line. */
  ends: Spot[];
  /** The width of the longest words on its lines. */
  words: number;
}

export type Line = readonly [from: Spot, to: Spot, words: number];

export const newSpot = (id: string | null, width = 0, height = 0): Spot => ({
  id,
  width,
  height,
  layer: 0,
  index: 0,
  x: 0,
  y: 0,
  above: [],
  below: [],
  ends: [],
  words: 0,
});

/** Good places take many rounds, but a request has only a few milliseconds. Nobody sees the difference in a graph with that many lines. */
export const roundsFor = (layers: readonly Spot[][], most: number): number =>
  Math.min(most, Math.max(4, Math.ceil(2400 / layers.flat().length)));

/** Every line leads down afterwards, except for one of each circle. */
export function assignLayers(spots: readonly Spot[], lines: readonly Line[]): void {
  const next = new Map<Spot, Set<Spot>>(spots.map((spot) => [spot, new Set()]));
  for (const [from, to] of lines) next.get(from)!.add(to);
  const isReached = new Set(lines.map(([, to]) => to));
  const starts = [...spots.filter((spot) => !isReached.has(spot)), ...spots];
  const state = new Map<Spot, 'open' | 'done'>();
  /** From the bottom to the top. */
  const sorted: Spot[] = [];
  const visit = (spot: Spot) => {
    state.set(spot, 'open');
    for (const other of next.get(spot)!) {
      if (state.get(other) === 'open') {
        next.get(spot)!.delete(other);
        next.get(other)!.add(spot);
      } else if (!state.has(other)) visit(other);
    }
    state.set(spot, 'done');
    sorted.push(spot);
  };
  for (const spot of starts) if (!state.has(spot)) visit(spot);

  const depth = new Map<Spot, number>();
  const waitsFor = new Map<Spot, number>(spots.map((spot) => [spot, 0]));
  for (const spot of sorted) {
    let deepest = 0;
    for (const other of next.get(spot)!) {
      deepest = Math.max(deepest, 1 + (depth.get(other) ?? 0));
      waitsFor.set(other, waitsFor.get(other)! + 1);
    }
    depth.set(spot, deepest);
  }
  const widths: number[] = [];
  let ready = spots.filter((spot) => waitsFor.get(spot) === 0);
  for (let layer = 0; ready.length > 0; layer++) {
    ready.sort((a, b) => depth.get(b)! - depth.get(a)!);
    const total = ready.reduce((sum, { width }) => sum + width + NODE_GAP, 0);
    const share = total / Math.ceil(total / WIDEST);
    const later: Spot[] = [];
    let width = 0;
    for (const spot of ready) {
      if (width >= share) {
        later.push(spot);
        continue;
      }
      spot.layer = layer;
      width += spot.width + NODE_GAP;
      for (const other of next.get(spot)!) {
        waitsFor.set(other, waitsFor.get(other)! - 1);
        if (waitsFor.get(other) === 0) later.push(other);
      }
    }
    widths[layer] = width;
    ready = later;
  }
  // What has more below than above moves down to it, so that lines are short.
  for (const spot of sorted) {
    const below = [...next.get(spot)!];
    if (below.length === 0 || below.length * 2 <= spot.ends.length) continue;
    const layer = Math.min(...below.map((other) => other.layer)) - 1;
    const most = Math.max(WIDEST / 2, widths[spot.layer]!);
    if (layer <= spot.layer || widths[layer]! + spot.width > most) continue;
    widths[spot.layer]! -= spot.width + NODE_GAP;
    widths[layer]! += spot.width + NODE_GAP;
    spot.layer = layer;
  }
}

/** From the top to the bottom, each from left to right, with few lines that cross. */
export function orderedLayers(spots: readonly Spot[], lines: readonly Line[]): Spot[][] {
  for (const line of lines) {
    const [upper, lower] = line[0].layer < line[1].layer ? line : [line[1], line[0]];
    let last = upper;
    for (let layer = upper.layer + 1; layer <= lower.layer; layer++) {
      const next = layer === lower.layer ? lower : pointOn(line, layer);
      last.below.push(next);
      next.above.push(last);
      last = next;
    }
  }
  const count = Math.max(...spots.map(({ layer }) => layer)) + 1;
  const layers = Array.from({ length: count }, (): Spot[] => []);
  const seen = new Set<Spot>();
  const add = (spot: Spot) => {
    if (seen.has(spot)) return;
    seen.add(spot);
    const layer = layers[spot.layer]!;
    spot.index = layer.length;
    layer.push(spot);
    spot.below.forEach(add);
  };
  for (const spot of spots.toSorted((a, b) => a.layer - b.layer)) add(spot);

  let best = layers.map((layer) => [...layer]);
  let fewest = countCrossings(best);
  const rounds = roundsFor(layers, ORDER_ROUNDS);
  for (let round = 0; round < rounds && fewest > 0; round++) {
    const goesDown = round % 2 === 0;
    for (const layer of goesDown ? layers : layers.toReversed()) {
      sortLayer(layer, goesDown ? 'above' : 'below', round % 4 > 1);
    }
    const crossings = countCrossings(layers);
    if (crossings >= fewest) continue;
    fewest = crossings;
    best = layers.map((layer) => [...layer]);
  }
  for (const layer of best) number(layer);
  return best;
}

const pointOn = ([from, to, words]: Line, layer: number): Spot => ({
  ...newSpot(null),
  layer,
  ends: [from, to],
  words,
});

export const number = (layer: Spot[]) => layer.forEach((spot, index) => (spot.index = index));

/** Next to each other what is connected with the same. Equal ones change places every other time, because that can help. */
function sortLayer(layer: Spot[], side: 'above' | 'below', swapsEqual: boolean): void {
  const wanted = new Map(
    layer.map((spot) => {
      const others = spot[side];
      const sum = others.reduce((total, { index }) => total + index, 0);
      return [spot, others.length > 0 ? sum / others.length : null];
    }),
  );
  // What has nothing on this side stays where it is.
  const movable = layer.filter((spot) => wanted.get(spot) !== null);
  const sorted = movable.toSorted(
    (a, b) =>
      wanted.get(a)! - wanted.get(b)! || (swapsEqual ? b.index - a.index : a.index - b.index),
  );
  let next = 0;
  layer.forEach((spot, index) => {
    if (wanted.get(spot) !== null) layer[index] = sorted[next++]!;
  });
  number(layer);
}

/** Counts pairs that are in one order above and in the other below, with sums over a tree instead of comparing all of them. */
export function countCrossings(layers: readonly Spot[][]): number {
  let crossings = 0;
  for (const layer of layers) {
    const size = Math.max(0, ...layer.flatMap(({ below }) => below.map(({ index }) => index + 1)));
    const sums = new Int32Array(size + 1);
    let total = 0;
    for (const { below } of layer) {
      for (const { index } of below) {
        let before = 0;
        for (let at = index + 1; at > 0; at -= at & -at) before += sums[at]!;
        crossings += total - before;
      }
      for (const { index } of below) {
        total++;
        for (let at = index + 1; at <= size; at += at & -at) sums[at]!++;
      }
    }
  }
  return crossings;
}
