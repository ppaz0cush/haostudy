import { DEFAULT_NODE_SIZE, type BoardNode } from '../entities/board';

type Box = Pick<BoardNode, 'x' | 'y' | 'width' | 'height'>;

const GAP = 28;

/** Positions for new nodes in rows beneath everything that is already on the board. */
export function findFreeSpots(nodes: readonly Box[], count: number): { x: number; y: number }[] {
  const left = nodes.length > 0 ? Math.min(...nodes.map((node) => node.x)) : 0;
  const bottom =
    nodes.length > 0 ? Math.max(...nodes.map((node) => node.y + node.height)) + 3 * GAP : 0;
  const perRow = 5;
  return Array.from({ length: count }, (_, index) => ({
    x: left + (index % perRow) * (DEFAULT_NODE_SIZE.width + GAP),
    y: bottom + Math.floor(index / perRow) * (DEFAULT_NODE_SIZE.height + GAP),
  }));
}
