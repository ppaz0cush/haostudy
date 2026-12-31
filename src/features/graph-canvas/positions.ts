import type { Point } from '@/shared/lib/edge-geometry';
import type { CanvasNode } from './types';

type Placed = Pick<CanvasNode, 'position' | 'parentId'>;

/** Where a node is on the canvas. React Flow counts from the corner of the frame that it is in. */
export function positionOf(
  { position, parentId }: Placed,
  find: (id: string) => Pick<CanvasNode, 'position'> | undefined,
): Point {
  const parent = parentId === undefined ? undefined : find(parentId);
  return parent
    ? { x: parent.position.x + position.x, y: parent.position.y + position.y }
    : { x: position.x, y: position.y };
}
