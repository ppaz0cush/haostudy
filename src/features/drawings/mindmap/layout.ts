import {
  branchesIn,
  findBranch,
  parentOf,
  type Branch,
  type ColorName,
  type Mindmap,
  type Side,
} from '@/domain';

/** What has to be known about the branches to give each of them its size. */
export interface Look {
  /** The width of a line of text in pixels. */
  measure: (text: string, size: number, weight: number) => number;
  wordsOf: (branch: Branch) => string;
  /** Whether it has a mark in front, because it leads somewhere. */
  isMarked: (branch: Branch) => boolean;
  /** What stands on the line to a branch. */
  labels: ReadonlyMap<string, string>;
}

export interface PlacedBranch {
  branch: Branch;
  parentId: string | null;
  depth: number;
  side: Side;
  tone: ColorName;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Its words as they are shown, broken into lines. */
  lines: readonly string[];
}

const MAX_WIDTH = 240;
/** Between a branch and what is below it. */
const GAP = 52;
const LABEL_SIZE = 10.5;
const LABEL_ROOM = 26;
export const LINE_HEIGHT = 1.4;
export const MARK_WIDTH = 16;
export const UNTITLED = 'New branch';

const STYLES = [
  { size: 18, weight: 650, across: 42, down: 24 },
  { size: 14, weight: 600, across: 30, down: 14 },
  { size: 13, weight: 450, across: 30, down: 10 },
] as const;
export const styleOf = (depth: number) => STYLES[Math.min(depth, 2) as 0 | 1 | 2];

/** An emoji, or a letter with its accents, stays one. */
const segmenter = new Intl.Segmenter();
const lettersOf = (text: string) => Array.from(segmenter.segment(text), ({ segment }) => segment);

/** Breaks at spaces, and inside of a word only when it is wider than a branch can be. */
function breakLines(text: string, widthOf: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/(?<=\s)/)) {
      if (line && widthOf((line + word).trimEnd()) > MAX_WIDTH) {
        lines.push(line.trimEnd());
        line = '';
      }
      line += word;
      while (widthOf(line.trimEnd()) > MAX_WIDTH) {
        const letters = lettersOf(line);
        let count = letters.length - 1;
        while (count > 1 && widthOf(letters.slice(0, count).join('')) > MAX_WIDTH) count--;
        lines.push(letters.slice(0, count).join(''));
        line = letters.slice(count).join('');
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

type Size = Pick<PlacedBranch, 'width' | 'height' | 'lines'>;
/** Measuring is what takes longest, and most branches stay the same. */
const known = new WeakMap<Look['measure'], Map<string, Size>>();
const MOST_KNOWN = 5_000;

function sizeOf(branch: Branch, depth: number, look: Look): Size {
  const words = look.wordsOf(branch) || UNTITLED;
  const isMarked = look.isMarked(branch);
  const key = `${Math.min(depth, 2)}${isMarked ? '+' : '-'}${words}`;
  const sizes = known.get(look.measure) ?? new Map<string, Size>();
  known.set(look.measure, sizes);
  const existing = sizes.get(key);
  if (existing) return existing;
  const { size, weight, across, down } = styleOf(depth);
  const widthOf = (text: string) => look.measure(text, size, weight);
  const lines = breakLines(words, widthOf);
  const found = {
    lines,
    width: Math.ceil(
      Math.max(44, Math.max(...lines.map(widthOf)) + across + (isMarked ? MARK_WIDTH : 0)),
    ),
    height: Math.ceil(lines.length * size * LINE_HEIGHT + down),
  };
  if (sizes.size > MOST_KNOWN) sizes.clear();
  sizes.set(key, found);
  return found;
}

const gapBelow = (depth: number) => (depth === 0 ? 26 : 9);

/** Everything that is not folded away, with its place. A branch stands in the middle of what is below it. */
export function layout({ root, isFree, center }: Mindmap, look: Look): PlacedBranch[] {
  const placed: PlacedBranch[] = [];
  const heights = new Map<Branch, number>();
  const heightOf = (branch: Branch, depth: number): number => {
    const existing = heights.get(branch);
    if (existing !== undefined) return existing;
    const own = sizeOf(branch, depth, look).height;
    const height = branch.isFolded ? own : Math.max(own, heightOfAll(branch.children, depth));
    heights.set(branch, height);
    return height;
  };
  const heightOfAll = (branches: readonly Branch[], depth: number) =>
    branches.reduce((sum, branch) => sum + heightOf(branch, depth + 1), 0) +
    Math.max(0, branches.length - 1) * gapBelow(depth);

  const put = (
    branch: Branch,
    parent: PlacedBranch,
    { edge, middle, side }: { edge: number; middle: number; side: Side },
  ) => {
    const depth = parent.depth + 1;
    const size = sizeOf(branch, depth, look);
    const item = {
      ...size,
      branch,
      parentId: parent.branch.id,
      depth,
      side,
      tone: branch.tone ?? parent.tone,
      x: side === 'right' ? edge : edge - size.width,
      y: middle - size.height / 2,
    };
    placed.push(item);
    if (!branch.isFolded) putBelow(item);
  };
  const putAll = (branches: readonly Branch[], parent: PlacedBranch, side: Side) => {
    const label = Math.max(
      0,
      ...branches.flatMap(({ id }) => look.labels.get(id) ?? []).map(widthOfLabel),
    );
    const room = Math.max(GAP, label + LABEL_ROOM);
    const edge = side === 'right' ? parent.x + parent.width + room : parent.x - room;
    let y = parent.y + parent.height / 2 - heightOfAll(branches, parent.depth) / 2;
    for (const branch of branches) {
      const height = heightOf(branch, parent.depth + 1);
      put(branch, parent, { edge, middle: y + height / 2, side });
      y += height + gapBelow(parent.depth);
    }
  };
  const widthOfLabel = (label: string) => look.measure(label, LABEL_SIZE, 450);
  const putBelow = (parent: PlacedBranch) => {
    const others: Branch[] = [];
    for (const child of parent.branch.children) {
      if (isFree && child.at) {
        put(child, parent, { edge: child.at.x, middle: child.at.y, side: child.at.side });
      } else if (!child.isLoose) others.push(child);
    }
    if (parent.depth > 0) return putAll(others, parent, parent.side);
    for (const side of ['right', 'left'] as const) {
      putAll(
        others.filter((child) => (child.side ?? 'right') === side),
        parent,
        side,
      );
    }
  };

  const size = sizeOf(root, 0, look);
  const { x, y } = center ?? { x: 0, y: 0 };
  const middle: PlacedBranch = {
    ...size,
    branch: root,
    parentId: null,
    depth: 0,
    side: 'right',
    tone: 'gray',
    x: x - size.width / 2,
    y: y - size.height / 2,
  };
  placed.push(middle);
  if (!root.isFolded) putBelow(middle);
  // What stands on its own comes below everything else.
  for (const branch of root.children) {
    if (!branch.isLoose || (isFree && branch.at)) continue;
    const bottom = Math.max(...placed.map((item) => item.y + item.height));
    const edge = middle.x;
    put(branch, middle, { edge, middle: bottom + 48 + heightOf(branch, 1) / 2, side: 'right' });
  }
  return placed;
}

const edgeOf = ({ side, x, width }: PlacedBranch) => (side === 'right' ? x : x + width);
const middleOf = ({ x, width }: PlacedBranch) => x + width / 2;

/** From now on, everything stays where it is. */
export function freeze(map: Mindmap, look: Look): void {
  for (const item of layout(map, look)) {
    const y = item.y + item.height / 2;
    if (item.depth === 0) map.center = { x: middleOf(item), y };
    else item.branch.at = { x: edgeOf(item), y, side: item.side };
  }
  map.isFree = true;
}

/**
 * Moves a branch with everything below it on a map where everything has its place. When it comes to the other side of what it is
 * below, everything below it turns around as well. The one in the middle moves alone.
 */
export function shiftBranch(
  map: Mindmap,
  id: string,
  { dx, dy }: { dx: number; dy: number },
  look: Look,
): void {
  const placed = new Map(layout(map, look).map((item) => [item.branch.id, item]));
  const item = placed.get(id);
  if (!item) return;
  const middle = middleOf(item) + dx;
  if (item.parentId === null) {
    map.center = { x: middle, y: item.y + item.height / 2 + dy };
    return;
  }
  const parent = placed.get(item.parentId)!;
  const side = item.branch.isLoose ? item.side : middle < middleOf(parent) ? 'left' : 'right';
  const isTurned = side !== item.side;
  if (item.depth === 1) item.branch.side = side;
  for (const { id: moved, at } of branchesIn(item.branch)) {
    if (!at) continue;
    // What is folded away has no width at the moment, and gets its place when it is opened.
    const width = placed.get(moved)?.width ?? 0;
    const own = at.side === 'right' ? at.x + width / 2 : at.x - width / 2;
    const next = isTurned ? 2 * middle - (own + dx) : own + dx;
    if (isTurned) at.side = at.side === 'right' ? 'left' : 'right';
    at.x = at.side === 'right' ? next - width / 2 : next + width / 2;
    at.y += dy;
  }
}

const DISTANCE = { x: 10, y: 7 };
const isTooClose = (a: PlacedBranch, b: PlacedBranch): boolean =>
  a.x < b.x + b.width + DISTANCE.x &&
  b.x < a.x + a.width + DISTANCE.x &&
  a.y < b.y + b.height + DISTANCE.y &&
  b.y < a.y + a.height + DISTANCE.y;

/** On a map where everything has its place, something new comes below its siblings, where nothing else is. */
export function findRoom(map: Mindmap, id: string, look: Look): void {
  const branch = findBranch(map.root, id);
  const above = parentOf(map.root, id);
  if (!branch || !above) return;
  const own = new Set(branchesIn(branch).map((one) => one.id));
  const others = layout(map, look).filter((item) => !own.has(item.branch.id));
  const parent = others.find((item) => item.branch === above);
  if (!parent) return;
  const side = parent.depth === 0 ? (branch.side ?? 'right') : parent.side;
  const last = others
    .filter(
      (item) =>
        item.parentId === above.id &&
        item.side === side &&
        Boolean(item.branch.isLoose) === Boolean(branch.isLoose),
    )
    .toSorted((a, b) => a.y - b.y)
    .at(-1);
  const { height } = sizeOf(branch, parent.depth + 1, look);
  const beside = side === 'right' ? parent.x + parent.width + GAP : parent.x - GAP;
  const at = {
    side,
    x: last ? edgeOf(last) : beside,
    y: last ? last.y + last.height + 9 + height / 2 : parent.y + parent.height / 2,
  };
  branch.at = at;
  const items = layout(map, look).filter((item) => own.has(item.branch.id));
  // Further down until nothing is in the way. Below the lowest one there always is room.
  for (let down = 0; ;) {
    const moved = items.map((item) => ({ ...item, y: item.y + down }));
    const steps = moved.flatMap((item) =>
      others
        .filter((other) => isTooClose(item, other))
        .map((other) => other.y + other.height + DISTANCE.y - item.y),
    );
    if (steps.length === 0) {
      at.y += down;
      break;
    }
    down += Math.max(1, ...steps);
  }
  freeze(map, look);
}

/** Lets the map arrange itself again, in the order and on the sides that everything has at the moment. */
export function sortMap(map: Mindmap, look: Look): void {
  const placed = new Map(layout(map, look).map((item) => [item.branch.id, item]));
  const center = placed.get(map.root.id)!;
  for (const branch of branchesIn(map.root)) {
    // What is folded away keeps its order.
    if (branch.children.every(({ id }) => placed.has(id))) {
      branch.children.sort((a, b) => placed.get(a.id)!.y - placed.get(b.id)!.y);
    }
    delete branch.at;
  }
  for (const child of map.root.children) {
    const item = placed.get(child.id);
    if (item && !child.isLoose) child.side = middleOf(item) < middleOf(center) ? 'left' : 'right';
  }
  delete map.isFree;
}

export interface BranchCurve {
  path: string;
  /** Where its label stands. */
  x: number;
  y: number;
}

/** The line to a branch. One that stands above or below the other is reached from there. */
export function curveBetween(from: PlacedBranch, to: PlacedBranch): BranchCurve {
  const [fromX, toX] = [middleOf(from), middleOf(to)];
  const [fromY, toY] = [from.y + from.height / 2, to.y + to.height / 2];
  const isRight = toX >= fromX;
  const isBeside = isRight ? to.x > from.x + from.width + 8 : to.x + to.width < from.x - 8;
  if (!isBeside) {
    const isDown = toY >= fromY;
    const start = isDown ? from.y + from.height : from.y;
    const end = isDown ? to.y : to.y + to.height;
    const bend = (start + end) / 2;
    return {
      path: `M${fromX},${start} C${fromX},${bend} ${toX},${bend} ${toX},${end}`,
      x: (fromX + toX) / 2,
      y: bend,
    };
  }
  const edge = isRight ? from.x + from.width : from.x;
  // The one in the middle covers the beginning of its lines.
  const start = from.depth === 0 ? fromX : edge;
  const end = isRight ? to.x : to.x + to.width;
  const bend = (start + end) / 2;
  return {
    path: `M${start},${fromY} C${bend},${fromY} ${bend},${toY} ${end},${toY}`,
    x: (edge + end) / 2,
    y: from.depth === 0 ? (fromY + 3 * toY) / 4 : (fromY + toY) / 2,
  };
}

/** What everything together needs. */
export function boundsOf(placed: readonly PlacedBranch[]) {
  const left = Math.min(...placed.map(({ x }) => x));
  const top = Math.min(...placed.map(({ y }) => y));
  return {
    x: left,
    y: top,
    width: Math.max(...placed.map(({ x, width }) => x + width)) - left,
    height: Math.max(...placed.map(({ y, height }) => y + height)) - top,
  };
}
