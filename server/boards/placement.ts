import {
  DEFAULT_NODE_SIZE,
  findFreeSpots,
  forceLayout,
  suggestNodeSize,
  type BoardNode,
  type Id,
  type NodePlacement,
} from '@/domain';
import type { WorkingCopy } from '../shared/working-copy';
import type { NewNode } from './schema';

/** The time grows with the square of the number, and a request has only a few milliseconds. */
const MOST_ARRANGED = 30;

/**
 * Finds a place for every node that comes without one: a new board is arranged by how its concepts are connected,
 * like in the app; on others the new ones follow below everything that is there.
 */
export function placeNodes(
  copy: WorkingCopy,
  existing: readonly BoardNode[],
  nodes: readonly NewNode[],
): Map<Id, NodePlacement> {
  const homeless = nodes.filter(({ x }) => x === undefined).map(({ conceptId }) => conceptId);
  const canArrange = existing.length === 0 && homeless.length === nodes.length;
  const places =
    canArrange && homeless.length <= MOST_ARRANGED
      ? arrange(copy, homeless)
      : placeBelow([...existing, ...nodes], homeless);
  return new Map(
    nodes.map(({ conceptId, ...given }) => {
      const sent = Object.fromEntries(
        Object.entries(given).filter(([, value]) => value !== undefined),
      );
      return [conceptId, { x: 0, y: 0, ...places.get(conceptId), ...sent }];
    }),
  );
}

const arrange = (copy: WorkingCopy, conceptIds: readonly Id[]): ReadonlyMap<Id, NodePlacement> =>
  forceLayout(
    conceptIds.map((id) => ({ id, ...suggestNodeSize(copy.get('concepts', id)?.title ?? '') })),
    copy
      .list('relationships')
      .map(({ sourceId, targetId }) => ({ source: sourceId, target: targetId })),
  );

function placeBelow(
  others: readonly (NewNode | BoardNode)[],
  conceptIds: readonly Id[],
): ReadonlyMap<Id, NodePlacement> {
  const boxes = others.flatMap(
    ({ x, y, width = DEFAULT_NODE_SIZE.width, height = DEFAULT_NODE_SIZE.height }) =>
      x === undefined || y === undefined ? [] : [{ x, y, width, height }],
  );
  const spots = findFreeSpots(boxes, conceptIds.length);
  return new Map(conceptIds.map((id, index) => [id, spots[index] ?? { x: 0, y: 0 }]));
}
