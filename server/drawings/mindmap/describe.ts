import { branchesIn, linkedItem, readMindmap, type Branch, type DrawingContent } from '@/domain';
import type { DrawnElement } from '../schema';

const linkTo = ({ link }: Branch) => (link && linkedItem(link)?.id) || undefined;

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
      const [parent, target] = [parents.get(branch.id), linkTo(branch)];
      return {
        id: branch.id,
        kind: 'branch',
        ...(branch.text && { words: branch.text }),
        ...(parent && { parent }),
        ...(target && { linkTo: target }),
      };
    }),
    ...lines.map(({ id, from, to, text }): DrawnElement => ({
      id,
      kind: 'line',
      ...(text && { words: text }),
      from,
      to,
    })),
  ];
}

/** As a list, which an AI understands better than places. `titleOf` says what something that a branch leads to is called now. */
export function outlineOf(
  { scene }: DrawingContent,
  titleOf: (id: string) => string | undefined,
): string {
  const { root, lines } = readMindmap(scene);
  const wordsOf = (branch: Branch | undefined): string => {
    const target = branch && linkTo(branch);
    const title = target && titleOf(target);
    return ((branch?.isNamed && title) || branch?.text || 'Untitled').replace(/\s*\n\s*/g, ' ');
  };
  const list = (branch: Branch, depth: number): string[] => {
    const target = linkTo(branch);
    const about = target ? ` (leads to ${target})` : '';
    return [
      `${'  '.repeat(depth)}- ${wordsOf(branch)}${about}`,
      ...branch.children.flatMap((child) => (child.isLoose ? [] : list(child, depth + 1))),
    ];
  };
  const loose = root.children.filter(({ isLoose }) => isLoose);
  const byId = new Map(branchesIn(root).map((branch) => [branch.id, branch]));
  return [
    ...list(root, 0),
    ...(loose.length > 0 ? ['', 'Beside it, without a branch:'] : []),
    ...loose.flatMap((branch) => list(branch, 0)),
    ...(lines.length > 0 ? ['', 'Lines that he has drawn between branches:'] : []),
    ...lines.map(
      ({ from, to, text }) =>
        `- ${wordsOf(byId.get(from))} → ${wordsOf(byId.get(to))}${text && `: ${text}`}`,
    ),
  ].join('\n');
}
