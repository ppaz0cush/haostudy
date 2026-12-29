import {
  DEFAULT_NODE_SIZE,
  findFreeSpots,
  frameOf,
  layeredLayout,
  planArrangement,
  suggestNodeSize,
  withTitle,
  type Arrangement,
  type BoardNode,
  type Id,
  type NodePlacement,
} from '@/domain';
import { ApiError } from '../http/errors';
import type { WorkingCopy } from '../shared/working-copy';
import type { NewNode } from './schema';

/** A request has only a few milliseconds, and more than this cannot be read as a graph anyway. */
export const MOST_ARRANGED = 100;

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
  // Whoever has not said where it goes does not expect it in a frame.
  boxes.push(...copy.list('boardFrames').map(withTitle));
  const spots = findFreeSpots(boxes, homeless.length);
  const [start = { x: 0, y: 0 }] = spots;
  const places = new Map<Id, Partial<NodePlacement> | undefined>(
    homeless.length > MOST_ARRANGED
      ? homeless.map(({ conceptId }, index) => [conceptId, spots[index]])
      : arrangeByLinks(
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

/** "Arrange all" of the app: everything gets a new place, and the board stays where it is. What is in a frame stays in it. */
export function rearrange(copy: WorkingCopy, boardId: Id): Arrangement {
  const nodes = copy.list('boardNodes');
  if (nodes.length > MOST_ARRANGED) {
    throw new ApiError(
      'bad_request',
      `arrange: this board has ${nodes.length} concepts, and only up to ${MOST_ARRANGED} can be arranged here. The user can do it in the app, with "Arrange"`,
    );
  }
  const frames = copy.list('boardFrames');
  if (nodes.length + frames.length === 0) return { nodes: [], frames: [] };
  const byId = new Map(frames.map((frame) => [frame.id, frame]));
  const nodeIds = new Map(nodes.map(({ id, conceptId }) => [conceptId, id]));
  const links = linksIn(copy, copy.get('boards', boardId)?.hiddenRelationshipIds);
  const plan = planArrangement(
    nodes.map((node) => ({ ...node, frameId: frameOf(node, byId)?.id ?? null })),
    frames,
    links.flatMap((link) => {
      const [source, target] = [nodeIds.get(link.source), nodeIds.get(link.target)];
      return source && target ? [{ ...link, source, target }] : [];
    }),
  );
  const insides = plan.inside.map(({ boxes, links: own }) => layeredLayout(boxes, own));
  const outside = plan.outside(insides);
  return plan.arranged(insides, layeredLayout(outside.boxes, outside.links));
}

/** Boxes with the ids of concepts get places by how these are connected, beginning at 0, 0. */
export function arrangeByLinks<B extends Box>(copy: WorkingCopy, boxes: readonly B[]) {
  const places = layeredLayout(boxes, linksIn(copy));
  return boxes.map((box) => ({ ...box, ...places.get(box.id)! }));
}

const linksIn = (copy: WorkingCopy, hiddenIds: readonly Id[] = []) =>
  copy
    .list('relationships')
    .filter(({ id }) => !hiddenIds.includes(id))
    .map(({ sourceId, targetId, typeId, label }) => ({
      source: sourceId,
      target: targetId,
      label: label || (copy.get('relationshipTypes', typeId)?.name ?? ''),
    }));
