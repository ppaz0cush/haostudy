import { EMPTY_MINDMAP, type DrawingContent, type JsonValue } from '../entities';
import { firstLine } from '../lines';
import { linesOfWords } from '../words-on-drawing';
import { branchesIn, walkBranches, type MapLine, type Mindmap, type Branch } from './tree';

/**
 * A branch as it is stored: in a list, with the id of the one above it. So whoever looks for links in drawings
 * (`server/search/narrowing.ts`) finds one branch after the other.
 */
interface StoredBranch extends Omit<Branch, 'children'> {
  parent?: string;
}

interface Scene extends Omit<Mindmap, 'root' | 'lines'> {
  branches: StoredBranch[];
  lines: MapLine[];
}

const CENTER = 'center';

/**
 * Whatever is stored, nothing of it is left out: a branch whose place cannot be found stands on its own. What a later version has
 * added stays as well.
 */
export function readMindmap(scene: JsonValue): Mindmap {
  const { branches = [], lines = [], ...rest } = (scene ?? {}) as unknown as Partial<Scene>;
  const all = branches.map(({ parent, ...branch }) => ({
    parent,
    branch: { ...branch, children: [] } as Branch,
  }));
  const root =
    all.find(({ parent, branch }) => parent === undefined && !branch.isLoose)?.branch ??
    ({ id: CENTER, text: '', children: [] } satisfies Branch);
  const byId = new Map(all.map(({ branch }) => [branch.id, branch]));
  for (const { parent, branch } of all) {
    if (branch === root) continue;
    const found = byId.get(parent ?? '');
    if (found && found !== branch) found.children.push(branch);
    else root.children.push({ ...branch, isLoose: true });
  }
  rescueCircles(root, [...byId.values()]);
  return { ...rest, root, lines };
}

/** Branches that are below each other would be nowhere. */
function rescueCircles(root: Branch, branches: readonly Branch[]): void {
  const reached = new Set(branchesIn(root).map(({ id }) => id));
  const lost = branches.filter(({ id }) => !reached.has(id));
  for (const branch of lost) root.children.push({ ...branch, children: [], isLoose: true });
}

/** Null as long as there is nothing on it. */
export function writeMindmap({ root, lines, ...rest }: Mindmap): JsonValue {
  if (!root.text && !root.link && !root.note && root.children.length === 0) return null;
  const branches: StoredBranch[] = [];
  walkBranches(root, (branch, parent) => {
    const { children: _children, ...stored } = branch;
    branches.push({ ...stored, ...(parent && { parent: parent.id }) });
  });
  // Without the properties that are undefined, as it will be when it comes back.
  return JSON.parse(JSON.stringify({ ...rest, branches, lines })) as JsonValue;
}

/** A new one, with what it is about in the middle. That is text of its own, and stays when the concept is renamed. */
export function beginMindmap(name: string): DrawingContent {
  const map = readMindmap(null);
  map.root.text = firstLine(name);
  return { ...EMPTY_MINDMAP, scene: writeMindmap(map), plainText: wordsOnMindmap(map) };
}

/** All words on it, also those in folded branches and in notes. */
export const wordsOnMindmap = ({ root, lines }: Mindmap): string =>
  linesOfWords([...branchesIn(root), ...lines]);
