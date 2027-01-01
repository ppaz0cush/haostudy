import { conceptOfLink } from '../document/links';
import type { ColorName, Id } from '../entities';

export type Side = 'left' | 'right';

/** One thing on a mindmap, with everything below it. */
export interface Branch {
  id: string;
  /** Of one that is called like what it leads to, the title from when the map was changed last. */
  text: string;
  children: Branch[];
  /** The address of a concept, as in a text. */
  link?: string;
  /** Shows the present title of what it leads to, because the user has written nothing of his own. */
  isNamed?: boolean;
  /** Markdown with the few things that a note can have. Left out when there is none. */
  note?: string;
  isFolded?: boolean;
  /** Of a main branch. */
  side?: Side;
  /** The one that it was given. Ask `tonesOn` for the one that it has: on older maps, only main branches say it. */
  tone?: ColorName;
  /** Only further down: it has the box of a main branch, because he has chosen its color or it was one before. Otherwise only its line has the color. */
  isBoxed?: boolean;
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
  /** Lines between its concepts are not shown. */
  hidesConnections?: boolean;
}

/** Of the one in the middle, and so of everything on a map on which he never chooses another one. */
export const FIRST_TONE: ColorName = 'blue';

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

/** The branches that lead to concepts, the first one for each concept. */
export function conceptBranches({ root }: Mindmap): Map<Id, Branch> {
  const found = new Map<Id, Branch>();
  walkBranches(root, (branch) => {
    const id = branch.link ? conceptOfLink(branch.link) : null;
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

/** A main branch gets the side with less on it. Its box needs no saying. */
function settle(root: Branch, branch: Branch): void {
  const others = root.children.filter((child) => child !== branch);
  const weightOf = (side: Side) =>
    others
      .filter((child) => (child.side ?? 'right') === side && !child.isLoose)
      .reduce((sum, child) => sum + branchesIn(child).length, 0);
  branch.side ??= weightOf('right') <= weightOf('left') ? 'right' : 'left';
  delete branch.isBoxed;
}

/** The color that each branch has. What does not say it itself is from an older map, and has that of the one above it. */
export function tonesOn({ root }: Mindmap): Map<string, ColorName> {
  const tones = new Map<string, ColorName>([[root.id, root.tone ?? FIRST_TONE]]);
  walkBranches(root, (branch, parent) => {
    if (!parent) return;
    const above = parent === root ? 'gray' : tones.get(parent.id)!;
    tones.set(branch.id, branch.tone ?? above);
  });
  return tones;
}

/** Something new, with everything below it, looks like the branch before it. */
export function lookLike(map: Mindmap, branch: Branch, beforeId: string): void {
  const before = findBranch(map.root, beforeId) ?? map.root;
  const tone = tonesOn(map).get(before.id)!;
  for (const one of branchesIn(branch)) {
    one.tone = tone;
    if (before.isBoxed) one.isBoxed = true;
  }
}

/** Changes only this one. Null makes it like the one above it again, without a box of its own. */
export function colorBranch(map: Mindmap, id: string, tone: ColorName | null): void {
  const { root } = map;
  const branch = findBranch(root, id);
  if (!branch) return;
  const [parent, tones] = [parentOf(root, id), tonesOn(map)];
  for (const child of branch.children) child.tone ??= tones.get(child.id)!;
  branch.tone = tone ?? tones.get(parent?.id ?? root.id)!;
  if (!tone) delete branch.isBoxed;
  else if (parent && parent !== root) branch.isBoxed = true;
}

/** Gives the color of a branch to everything below it. What stands on its own is below nothing. */
export function colorBelow(map: Mindmap, id: string): void {
  const branch = findBranch(map.root, id);
  if (!branch) return;
  const tone = tonesOn(map).get(id)!;
  for (const child of branch.children) {
    if (!child.isLoose) for (const one of branchesIn(child)) one.tone = tone;
  }
}

/** Every branch says itself how it looks, so that a part of the map looks the same elsewhere. */
export function sayLooks(map: Mindmap): void {
  const tones = tonesOn(map);
  walkBranches(map.root, (branch, parent) => {
    branch.tone = tones.get(branch.id)!;
    if (!parent || parent === map.root) branch.isBoxed = true;
  });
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

/** On a branch or a line. An empty one takes it away. */
export function noteOnMap({ root, lines }: Mindmap, id: string, note: string): void {
  for (const one of [...branchesIn(root), ...lines]) {
    if (one.id !== id) continue;
    if (note.trim()) one.note = note;
    else delete one.note;
  }
}

/** Puts it below another branch, unless that is somewhere below it itself. It looks as before. */
export function moveBranch(map: Mindmap, id: string, toId: string, side?: Side): void {
  const { root } = map;
  const branch = findBranch(root, id);
  if (!branch || branch === root || findBranch(branch, toId) || !findBranch(root, toId)) return;
  branch.tone = tonesOn(map).get(id)!;
  if (toId !== root.id && root.children.includes(branch)) branch.isBoxed = true;
  takeOut(map, id);
  for (const one of branchesIn(branch)) delete one.at;
  delete branch.side;
  delete branch.isLoose;
  if (toId === root.id && side) branch.side = side;
  addChild(map, toId, branch);
}

/** Lets it stand on its own. It keeps its color. */
export function detachBranch(map: Mindmap, id: string): void {
  const branch = findBranch(map.root, id);
  if (!branch || branch === map.root) return;
  branch.tone = tonesOn(map).get(id)!;
  delete branch.isBoxed;
  takeOut(map, id);
  map.root.children.push({ ...branch, isLoose: true });
}

/** The same once more, for another place. */
export const copyBranch = (branch: Branch): Branch => {
  const { at: _, side: __, isLoose: ___, ...rest } = branch;
  return { ...rest, id: crypto.randomUUID(), children: branch.children.map(copyBranch) };
};
