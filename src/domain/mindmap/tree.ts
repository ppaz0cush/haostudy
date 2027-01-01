import type { ColorName, Id } from '../entities';
import { linkedItem } from '../document/links';

export type Side = 'left' | 'right';

/** One thing on a mindmap, with everything below it. */
export interface Branch {
  id: string;
  /** Of one that is called like what it leads to, the title from when the map was changed last. */
  text: string;
  children: Branch[];
  /** The address of a concept or question, as in a text. */
  link?: string;
  /** Shows the present title of what it leads to, because the user has written nothing of his own. */
  isNamed?: boolean;
  /** Markdown with the few things that a note can have. Left out when there is none. */
  note?: string;
  isFolded?: boolean;
  /** Of a main branch. */
  side?: Side;
  /** Everything below it has the same, unless it has one of its own. */
  tone?: ColorName;
  /** Stands on its own, without a line. Only directly below the one in the middle. */
  isLoose?: boolean;
  /** Where the user has put it: the edge that faces the branch above it, and its middle. */
  at?: { x: number; y: number; side: Side };
}

/** Only drawn. It exists on this map, and says nothing about the knowledge. */
export interface MapLine {
  id: string;
  from: string;
  to: string;
  text: string;
  note?: string;
}

export interface Mindmap {
  root: Branch;
  lines: MapLine[];
  /** Everything stays where it is. Otherwise, the map arranges itself. */
  isFree?: boolean;
  center?: { x: number; y: number };
  /** Connections between its concepts are not shown. */
  hidesConnections?: boolean;
}

/** The colors that branches get, one after the other. */
const TONES: readonly ColorName[] = [
  'blue',
  'green',
  'orange',
  'purple',
  'teal',
  'pink',
  'amber',
  'red',
  'indigo',
];

export const createBranch = (text = ''): Branch => ({
  id: crypto.randomUUID(),
  text,
  children: [],
});

export function walkBranches(
  branch: Branch,
  visit: (branch: Branch, parent: Branch | null) => void,
  parent: Branch | null = null,
): void {
  visit(branch, parent);
  for (const child of branch.children) walkBranches(child, visit, branch);
}

export function branchesIn(branch: Branch): Branch[] {
  const found: Branch[] = [];
  walkBranches(branch, (one) => found.push(one));
  return found;
}

export const findBranch = (root: Branch, id: string | null): Branch | undefined =>
  branchesIn(root).find((branch) => branch.id === id);

export const parentOf = (root: Branch, id: string): Branch | undefined =>
  branchesIn(root).find(({ children }) => children.some((child) => child.id === id));

const conceptIn = (link: string): Id | null => {
  const item = linkedItem(link);
  return item?.type === 'concept' ? item.id : null;
};

/** The branches that lead to concepts, the first one for each concept. In Tech and Life, `conceptOf` is `conceptOfLink`. */
export function conceptBranches(
  { root }: Mindmap,
  conceptOf: (link: string) => Id | null = conceptIn,
): Map<Id, Branch> {
  const found = new Map<Id, Branch>();
  walkBranches(root, (branch) => {
    const id = branch.link ? conceptOf(branch.link) : null;
    if (id && !found.has(id)) found.set(id, branch);
  });
  return found;
}

/** Works on a copy, so that every earlier state stays for undo. */
export function changeMap(map: Mindmap, change: (copy: Mindmap) => void): Mindmap {
  const copy = structuredClone(map);
  change(copy);
  return copy;
}

/** A main branch gets a color of its own, and the side with less on it. */
function settle(root: Branch, branch: Branch): void {
  const others = root.children.filter((child) => child !== branch);
  const weightOf = (side: Side) =>
    others
      .filter((child) => (child.side ?? 'right') === side && !child.isLoose)
      .reduce((sum, child) => sum + branchesIn(child).length, 0);
  branch.side ??= weightOf('right') <= weightOf('left') ? 'right' : 'left';
  branch.tone ??=
    TONES.find((tone) => others.every((child) => child.tone !== tone)) ??
    TONES[others.length % TONES.length]!;
}

export function addChild({ root }: Mindmap, parentId: string, branch: Branch): void {
  const parent = findBranch(root, parentId) ?? root;
  delete parent.isFolded;
  parent.children.push(branch);
  if (parent === root) settle(root, branch);
}

/** Below the branch with this id. What is in the middle has no siblings, so it gets a branch. */
export function addSibling(map: Mindmap, id: string, branch: Branch): void {
  const { root } = map;
  const parent = parentOf(root, id);
  if (!parent) return addChild(map, root.id, branch);
  const index = parent.children.findIndex((child) => child.id === id);
  if (parent === root) {
    const { side, isLoose } = parent.children[index]!;
    if (side) branch.side = side;
    if (isLoose) branch.isLoose = true;
  }
  parent.children.splice(index + 1, 0, branch);
  if (parent === root) settle(root, branch);
}

/** With everything below it, and the lines that end there. Returns the id of the one to go on with. */
export function removeBranch(map: Mindmap, id: string): string {
  const next = takeOut(map, id);
  const left = new Set(branchesIn(map.root).map((branch) => branch.id));
  map.lines = map.lines.filter(({ from, to }) => left.has(from) && left.has(to));
  return next;
}

function takeOut({ root }: Mindmap, id: string): string {
  const parent = parentOf(root, id);
  if (!parent) return root.id;
  const index = parent.children.findIndex((child) => child.id === id);
  parent.children.splice(index, 1);
  return (parent.children[index] ?? parent.children[index - 1] ?? parent).id;
}

/** Puts it below another branch, unless that is somewhere below it itself. */
export function moveBranch(map: Mindmap, id: string, toId: string, side?: Side): void {
  const { root } = map;
  const branch = findBranch(root, id);
  if (!branch || branch === root || findBranch(branch, toId) || !findBranch(root, toId)) return;
  takeOut(map, id);
  for (const one of branchesIn(branch)) delete one.at;
  delete branch.side;
  delete branch.isLoose;
  if (toId !== root.id) delete branch.tone;
  else if (side) branch.side = side;
  addChild(map, toId, branch);
}

/** Lets it stand on its own. It keeps its color. */
export function detachBranch(map: Mindmap, id: string, tone: ColorName): void {
  const branch = findBranch(map.root, id);
  if (!branch || branch === map.root) return;
  takeOut(map, id);
  map.root.children.push({ ...branch, tone: branch.tone ?? tone, isLoose: true });
}

/** The same once more, for another place. */
export const copyBranch = (branch: Branch): Branch => {
  const { at: _, side: __, isLoose: ___, ...rest } = branch;
  return { ...rest, id: crypto.randomUUID(), children: branch.children.map(copyBranch) };
};
