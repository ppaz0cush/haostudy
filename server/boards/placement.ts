import {
  DEFAULT_NODE_SIZE,
  findFreeSpots,
  layeredLayout,
  suggestNodeSize,
  type BoardNode,
  type Id,
  type NodePatch,
  type NodePlacement,
} from '@/domain';
import { ApiError } from '../http/errors';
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
      : arrange(
          copy,
          homeless.map((node) => boxFor(copy, node)),
        ).map(({ id, x, y, ...size }) => [id, { x: start.x + x, y: start.y + y, ...size }]),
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

type Box = Pick<BoardNode, 'id' | 'width' | 'height'>;

const boxFor = (copy: WorkingCopy, { conceptId, width, height }: NewNode): Box => {
  const size = suggestNodeSize(copy.get('concepts', conceptId)?.title ?? '');
  return { id: conceptId, width: width ?? size.width, height: height ?? size.height };
};

/** "Arrange all" of the app: everything gets a new place, and the board stays where it is. */
export function rearrange(
  copy: WorkingCopy,
  nodes: readonly BoardNode[],
  hiddenIds: readonly Id[],
): NodePatch[] {
  if (nodes.length > MOST_ARRANGED) {
    throw new ApiError(
      'bad_request',
      `arrange: this board has ${nodes.length} concepts, and only up to ${MOST_ARRANGED} can be arranged here. The user can do it in the app, with "Arrange"`,
    );
  }
  const left = Math.min(...nodes.map(({ x }) => x));
  const top = Math.min(...nodes.map(({ y }) => y));
  const boxes = nodes.map(({ conceptId, width, height }) => ({ id: conceptId, width, height }));
  return arrange(copy, boxes, hiddenIds).map(({ x, y }, index) => ({
    id: nodes[index]!.id,
    x: left + x,
    y: top + y,
  }));
}

function arrange(copy: WorkingCopy, boxes: readonly Box[], hiddenIds: readonly Id[] = []) {
  const links = copy
    .list('relationships')
    .filter(({ id }) => !hiddenIds.includes(id))
    .map(({ sourceId, targetId, typeId, label }) => ({
      source: sourceId,
      target: targetId,
      label: label || (copy.get('relationshipTypes', typeId)?.name ?? ''),
    }));
  const places = layeredLayout(boxes, links);
  return boxes.map((box) => ({ ...box, ...places.get(box.id)! }));
}
