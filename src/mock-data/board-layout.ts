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

const RING = { x: 235, y: 132 };
const CLUSTER_GAP = { x: 120, y: 100 };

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
  const clusterWidth = 2 * RING.x + 190 + CLUSTER_GAP.x;
  const clusterHeight = 2 * RING.y + 60 + CLUSTER_GAP.y;
  return groups.flatMap(({ concepts }, group) => {
    const column = group % columns;
    const row = Math.floor(group / columns);
    const centerX = column * clusterWidth + (row % 2) * 70;
    const centerY = row * clusterHeight + (column % 2) * 46;
    const members = concepts.length - 1;
    return concepts.map((concept, index) => {
      const isHub = index === 0;
      const width = Math.min(210, Math.max(116, Math.round(titleOf(concept).length * 7.4 + 34)));
      const height = isHub ? 54 : 42;
      const angle = ((index - 1) / members) * 2 * Math.PI - Math.PI / 2 + (group % 3) * 0.2;
      // Large groups need a wider ring to keep their nodes apart.
      const stretch = members > 8 ? members / 8 : 1;
      const x = isHub ? 0 : Math.cos(angle) * RING.x * stretch + random.int(-12, 12);
      const y = isHub ? 0 : Math.sin(angle) * RING.y * stretch + random.int(-8, 8);
      return {
        concept,
        x: Math.round(centerX + x - width / 2),
        y: Math.round(centerY + y - height / 2),
        width: isHub ? width + 14 : width,
        height,
        group,
        isHub,
      };
    });
  });
}
