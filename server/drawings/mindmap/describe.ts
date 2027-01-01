import {
  branchesIn,
  conceptBranches,
  conceptOfLink,
  linesBetween,
  readMindmap,
  type Branch,
  type DrawingContent,
} from '@/domain';
import type { DrawnElement } from '../schema';
import { namesOf, section, tellArrow, tellLine, tellThing, type Knowledge } from '../telling';

const conceptOf = ({ link }: Branch) => (link ? conceptOfLink(link) : null);

/** Every branch with the one above it, and the lines that are only drawn. */
export function describeBranches({ scene }: DrawingContent): DrawnElement[] {
  const { root, lines } = readMindmap(scene);
  if (scene === null) return [];
  const parents = new Map(
    branchesIn(root).flatMap((one) =>
      one.children.flatMap((child) => (child.isLoose ? [] : [[child.id, one.id] as const])),
    ),
  );
  return [
    ...branchesIn(root).map((branch): DrawnElement => {
      const [parent, target] = [parents.get(branch.id), conceptOf(branch)];
      return {
        id: branch.id,
        kind: 'branch',
        ...(branch.text && { words: branch.text }),
        ...(branch.note && { note: branch.note }),
        ...(parent && { parent }),
        ...(target && { linkTo: target }),
      };
    }),
    ...lines.map(({ id, from, to, text, note }): DrawnElement => ({
      id,
      kind: 'line',
      ...(text && { words: text }),
      ...(note && { note }),
      from,
      to,
    })),
  ];
}

/** As a list, which an AI understands better than places. */
export function tellMindmap(
  { scene }: DrawingContent,
  { titleOf, adjacency, kindOf }: Knowledge,
): string[] {
  const map = readMindmap(scene);
  const { root, lines } = map;
  const wordsOf = (branch: Branch): string => {
    const conceptId = conceptOf(branch);
    return (branch.isNamed && conceptId && titleOf(conceptId)) || branch.text;
  };
  const tell = (branch: Branch, depth: number): string[] => [
    tellThing({ words: wordsOf(branch), conceptId: conceptOf(branch), note: branch.note }, titleOf)
      .split('\n')
      .map((line) => '  '.repeat(depth) + line)
      .join('\n'),
    ...branch.children.flatMap((child) => (child.isLoose ? [] : tell(child, depth + 1))),
  ];
  const names = namesOf(branchesIn(root).map((one) => ({ id: one.id, words: wordsOf(one) })));
  const nameOf = (id: string) => names.get(id) ?? 'a branch that is gone';
  return [
    'This is a mindmap. What is further to the right belongs to what is above it. What has an id after its words is a concept.',
    ...section('Branches:', tell(root, 0)),
    ...section(
      'Beside it, without a branch:',
      root.children.filter(({ isLoose }) => isLoose).flatMap((branch) => tell(branch, 0)),
    ),
    ...section(
      `Lines between its concepts. They are the same wherever these two are${map.hidesConnections ? ', and the user does not show them here' : ''}:`,
      linesBetween(conceptBranches(map), adjacency).map((line) => tellLine(line, nameOf, kindOf)),
    ),
    ...section(
      'Lines that are only drawn between branches:',
      lines.map(({ from, to, text, note }) =>
        tellArrow({ from: nameOf(from), to: nameOf(to), words: text, note }),
      ),
    ),
  ];
}
