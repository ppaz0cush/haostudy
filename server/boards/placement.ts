import {
  DEFAULT_NODE_SIZE,
  findFreeSpots,
  layeredLayout,
  suggestNodeSize,
  type BoardNode,
  type Id,
  type NodePlacement,
} from '@/domain';
import type { WorkingCopy } from '../shared/working-copy';
import type { NewNode } from './schema';

/** A request has only a few milliseconds, and more than this cannot be read as a graph anyway. */
const MOST_ARRANGED = 100;

/**
 * Finds a place for every node that comes without one. They are arranged by how they are connected with each other,
 * below everything that has a place, so that nothing moves and nothing is covered.
 */
export function placeNodes(
  copy: WorkingCopy,
  existing: readonly BoardNode[],
  nodes: readonly NewNode[],
): Map<Id, NodePlacement> {
  const homeless = nodes.filter(({ x }) => x === undefined);
  const boxes = [...existing, ...nodes].flatMap(
    ({ x, y, width = DEFAULT_NODE_SIZE.width, height = DEFAULT_NODE_SIZE.height }) =>
      x === undefined || y === undefined ? [] : [{ x, y, width, height }],
  );
  const spots = findFreeSpots(boxes, homeless.length);
  const [start = { x: 0, y: 0 }] = spots;
  const places = new Map<Id, Partial<NodePlacement> | undefined>(
    homeless.length > MOST_ARRANGED
      ? homeless.map(({ conceptId }, index) => [conceptId, spots[index]])
      : arrange(copy, homeless).map(({ id, x, y, ...size }) => [
          id,
          { x: start.x + x, y: start.y + y, ...size },
        ]),
  );
  return new Map(
    nodes.map(({ conceptId, ...given }) => [
      conceptId,
      { x: 0, y: 0, ...places.get(conceptId), ...sentOf(given) },
    ]),
  );
}

const sentOf = (given: Omit<NewNode, 'conceptId'>) =>
  Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined));

function arrange(copy: WorkingCopy, nodes: readonly NewNode[]) {
  const boxes = nodes.map(({ conceptId, width, height }) => {
    const size = suggestNodeSize(copy.get('concepts', conceptId)?.title ?? '');
    return { id: conceptId, width: width ?? size.width, height: height ?? size.height };
  });
  const links = copy.list('relationships').map(({ sourceId, targetId, typeId, label }) => ({
    source: sourceId,
    target: targetId,
    label: label || (copy.get('relationshipTypes', typeId)?.name ?? ''),
  }));
  const places = layeredLayout(boxes, links);
  return boxes.map((box) => ({ ...box, ...places.get(box.id)! }));
}
