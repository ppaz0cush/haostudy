import { separateBoxes, suggestNodeSize } from '@/domain';
import type { BoardContent } from './content-types';
import type { Random } from './random';

export interface PlacedNode {
  concept: string;
  x: number;
  y: number;
  width: number;
  height: number;
  group: number;
  isHub: boolean;
}

const RING = { x: 178, y: 98 };
const CLUSTER = { width: 560, height: 318 };

/**
 * Imitates a board someone arranged by hand: one cluster per group with the central concept in
 * the middle, clusters laid out in rows, and slightly uneven positions.
 */
export function layoutBoard(
  { groups }: BoardContent,
  titleOf: (concept: string) => string,
  random: Random,
): PlacedNode[] {
  const columns = Math.max(1, Math.round(Math.sqrt(groups.length * 1.1)));
  const nodes = groups.flatMap(({ concepts }, group) => {
    const column = group % columns;
    const row = Math.floor(group / columns);
    const centerX = column * CLUSTER.width + (row % 2) * 60;
    const centerY = row * CLUSTER.height + (column % 2) * 36;
    const members = concepts.length - 1;
    return concepts.map((concept, index) => {
      const isHub = index === 0;
      const size = suggestNodeSize(titleOf(concept));
      const width = Math.min(200, size.width) + (isHub ? 14 : 0);
      const height = isHub ? 52 : size.height;
      const angle = ((index - 1) / members) * 2 * Math.PI - Math.PI / 2 + (group % 3) * 0.2;
      // Large groups need a wider ring to keep their nodes apart.
      const stretch = members > 8 ? members / 8 : 1;
      const x = isHub ? 0 : Math.cos(angle) * RING.x * stretch + random.int(-12, 12);
      const y = isHub ? 0 : Math.sin(angle) * RING.y * stretch + random.int(-8, 8);
      return {
        concept,
        x: centerX + x - width / 2,
        y: centerY + y - height / 2,
        width,
        height,
        group,
        isHub,
      };
    });
  });
  const boxes = separateBoxes(nodes);
  return nodes.map((node, index) => ({ ...node, ...boxes[index]! }));
}
