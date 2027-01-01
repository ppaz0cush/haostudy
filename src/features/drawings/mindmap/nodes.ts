import type { Node } from '@xyflow/react';
import { branchesIn, isSame, type ColorName, type Id } from '@/domain';
import type { Knowledge } from '../knowledge';
import { targetOf } from './knowledge';
import { styleOf, type PlacedBranch } from './layout';

/** Everything that a branch on the canvas shows. */
export interface BranchLook extends Record<string, unknown> {
  lines: readonly string[];
  depth: number;
  rank: PlacedBranch['rank'];
  side: PlacedBranch['side'];
  tone: ColorName;
  isUntitled: boolean;
  conceptId: Id | null;
  note: string | undefined;
  /** What it leads to, when that is not what it says. */
  hint: string | undefined;
  /** How many branches are below it. */
  below: number;
  isFolded: boolean;
  isSelected: boolean;
  isWriting: boolean;
  isTarget: boolean;
}
export type BranchNode = Node<BranchLook, 'branch'>;

interface Situation {
  knowledge: Knowledge;
  selectedId: string | null;
  writingId: string | null;
  targetId: string | null;
  movingIds: ReadonlySet<string>;
  isConnecting: boolean;
}

/**
 * Turns branches into what the canvas draws. A branch that looks and stands as before stays the same object, so that only those that
 * have changed are drawn again. While one is dragged, that is one of hundreds.
 */
export function createNodeMaker() {
  let last = new Map<string, BranchNode>();
  return (placed: readonly PlacedBranch[], situation: Situation): BranchNode[] => {
    const nodes = placed.map((item) => {
      const node = toNode(item, situation);
      const before = last.get(node.id);
      return before && isSame(before, node) ? before : node;
    });
    last = new Map(nodes.map((node) => [node.id, node]));
    return nodes;
  };
}

function toNode(
  { branch, x, y, width, height, lines, depth, rank, side, tone }: PlacedBranch,
  { knowledge, selectedId, writingId, targetId, movingIds, isConnecting }: Situation,
): BranchNode {
  const target = targetOf(branch, knowledge);
  const { id } = branch;
  const isMoving = movingIds.has(id);
  const isWriting = writingId === id;
  const title = target && (target.title ?? 'This concept no longer exists');
  return {
    id,
    type: 'branch',
    position: { x, y },
    width,
    height,
    measured: { width, height },
    draggable: !isConnecting && !isWriting,
    className: movingIds.size > 0 ? '' : 'map-settling',
    zIndex: isWriting || isMoving ? 10 : 0,
    style: isMoving && targetId ? { opacity: 0.6 } : {},
    data: {
      lines,
      depth,
      rank,
      side,
      tone,
      isUntitled: !branch.text && !target,
      conceptId: target && target.title !== null ? target.id : null,
      note: branch.note,
      hint: title && title !== lines.join(' ') ? title : undefined,
      below: branchesIn(branch).length - 1,
      isFolded: Boolean(branch.isFolded),
      isSelected: selectedId === id,
      isWriting,
      isTarget: targetId === id,
    },
  };
}

export const fontOf = (rank: PlacedBranch['rank']) => {
  const { size, weight } = styleOf(rank);
  return { fontSize: size, fontWeight: weight };
};
