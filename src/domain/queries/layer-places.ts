import { countCrossings, NODE_GAP, number, roundsFor, type Spot } from './layers';

/** Between a node and a line that passes it. */
const LINE_GAP = 18;
/** Between two layers. More of it when lines are flat, because they would run over the neighbors of a node. */
const LAYER_GAP = 78;
const MOST_LAYER_GAP = 220;
const PLACE_ROUNDS = 16;
/** Of the words on a line. */
const WORDS_HEIGHT = 20;
/** Lines cannot give way. */
const LINE_WEIGHT = 100;

const middleOf = (spots: readonly Spot[]): number =>
  spots.reduce((sum, { x }) => sum + x, 0) / spots.length;

/** The first rounds bring together what is connected. The others keep nodes away from the straight lines that pass their layer. */
export function placeLayers(layers: readonly Spot[][]): void {
  for (const layer of layers) settle(layer, () => 0);
  const rounds = roundsFor(layers, PLACE_ROUNDS);
  let fewest = Infinity;
  let best = new Map<Spot, number>();
  for (let round = 0; round < rounds; round++) {
    placeInHeight(layers);
    /** Less and less, because a line that still moves runs over what has just made place for it. */
    const pull = Math.min(1, 2 * (1 - (round + 1) / rounds));
    for (const layer of round % 2 === 0 ? layers : layers.toReversed()) {
      for (const spot of layer) if (spot.id === null) followLine(spot);
      if (round >= rounds / 2) layer.sort((a, b) => a.x - b.x);
      settle(layer, (spot) =>
        spot.id === null ? spot.x : spot.x + (middleOf(spot.ends) - spot.x) * pull,
      );
    }
    if (round < rounds / 2) continue;
    placeInHeight(layers);
    layers.forEach(number);
    const faults = 2 * countCovered(layers) + countCrossings(layers);
    if (faults >= fewest) continue;
    fewest = faults;
    best = new Map(layers.flat().map((spot) => [spot, spot.x]));
  }
  for (const [spot, x] of best) spot.x = x;
  straighten(layers, 'below');
  straighten(layers.toReversed(), 'above');
  placeInHeight(layers);
}

/** What is alone in each of the first layers stands in the middle of what it leads to. So a chain into the graph is straight. */
function straighten(layers: readonly Spot[][], inside: 'above' | 'below'): void {
  const end = layers.findIndex(({ length }) => length > 1);
  for (const [spot] of layers.slice(0, end).toReversed()) {
    const next = spot![inside];
    if (next.every(({ id }) => id !== null)) spot!.x = middleOf(next);
  }
}

/** To where the line between its two ends really passes the layer, as wide as it and its words are there. */
function followLine(spot: Spot): void {
  const [from, to] = spot.ends as [Spot, Spot];
  const slope = (to.x - from.x) / (to.y - from.y);
  spot.x = from.x + slope * (spot.y - from.y);
  spot.width = Math.abs(slope) * spot.height;
  // The words are in the middle of the line.
  const below = (from.y + to.y) / 2 - spot.y;
  if (Math.abs(below) < (spot.height + WORDS_HEIGHT) / 2) {
    spot.width = Math.max(spot.width, spot.words + 2 * Math.abs(slope * below));
  }
}

function countCovered(layers: readonly Spot[][]): number {
  let covered = 0;
  for (const layer of layers) {
    const nodes = layer.filter(({ id }) => id !== null);
    for (const spot of layer) {
      if (spot.id !== null) continue;
      followLine(spot);
      if (nodes.some(({ x, width }) => Math.abs(x - spot.x) < (width + spot.width) / 2 + 4))
        covered++;
    }
  }
  return covered;
}

/** Flat lines need more height, or they run over the neighbors of the node that they start from. */
function placeInHeight(layers: readonly Spot[][]): void {
  let top = 0;
  for (const layer of layers) {
    let height = 0;
    let farthest = 0;
    for (const spot of layer) {
      if (spot.id !== null) height = Math.max(height, spot.height);
      for (const other of spot.below) farthest = Math.max(farthest, Math.abs(other.x - spot.x));
    }
    for (const spot of layer) {
      spot.y = top + height / 2;
      if (spot.id === null) spot.height = height;
    }
    top += height + Math.min(MOST_LAYER_GAP, Math.max(LAYER_GAP, farthest / 6));
  }
}

/** Half of the distance is left in the middle of two lines from the same node, where their words are. */
function distanceBetween(left: Spot, right: Spot): number {
  const isLine = left.id === null || right.id === null;
  const apart = (left.width + right.width) / 2 + (isLine ? LINE_GAP : NODE_GAP);
  if (isLine || !left.ends.some((end) => right.ends.includes(end))) return apart;
  return Math.max(apart, left.words + right.words + LINE_GAP);
}

/** Moves the spots of a layer as close as possible to where they want to be, without changing their order or getting too close. */
function settle(layer: readonly Spot[], wanted: (spot: Spot) => number): void {
  /** Spots that touch each other move together, to the average of what they want. */
  const runs: { sum: number; weight: number; count: number }[] = [];
  const offsets: number[] = [];
  layer.forEach((spot, index) => {
    const offset = index === 0 ? 0 : offsets[index - 1]! + distanceBetween(layer[index - 1]!, spot);
    offsets.push(offset);
    const weight = spot.id === null ? LINE_WEIGHT : 1;
    let run = { sum: (wanted(spot) - offset) * weight, weight, count: 1 };
    for (
      let last = runs.at(-1);
      last && last.sum / last.weight >= run.sum / run.weight;
      last = runs.at(-1)
    ) {
      run = {
        sum: last.sum + run.sum,
        weight: last.weight + run.weight,
        count: last.count + run.count,
      };
      runs.pop();
    }
    runs.push(run);
  });
  let index = 0;
  for (const { sum, weight, count } of runs) {
    for (const end = index + count; index < end; index++) {
      layer[index]!.x = sum / weight + offsets[index]!;
    }
  }
}
