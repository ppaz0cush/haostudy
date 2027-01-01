import { MIN_FRAME_SIZE } from '../entities';
import {
  findSpotInFrame,
  frameAround,
  frameAt,
  grownFor,
  isInside,
  withTitle,
} from '../queries/frames';
import { findFreeCenter } from '../queries/placement';
import type { Box, Graph, GraphFrame, GraphNode } from './graph';

export const findFrame = ({ frames }: Pick<Graph, 'frames'>, id: string | null | undefined) =>
  frames.find((frame) => frame.id === id);

export const nodesInFrame = ({ nodes }: Pick<Graph, 'nodes'>, frameId: string): GraphNode[] =>
  nodes.filter((node) => node.frameId === frameId);

export function putInto(node: GraphNode, frame: GraphFrame | null | undefined): void {
  if (frame) node.frameId = frame.id;
  else delete node.frameId;
}

/** In the frame that is where it stands now. */
export const settle = ({ frames }: Graph, node: GraphNode): void =>
  putInto(node, frameAt(frames, node));

const isLoose = (graph: Graph, { frameId }: GraphNode) => findFrame(graph, frameId) === undefined;

/** What is inside and in no other frame belongs to it from now on, and also these nodes. */
export function addFrame(
  graph: Graph,
  { title, color, x, y, width, height }: Omit<GraphFrame, 'id'>,
  nodeIds: readonly string[] = [],
): GraphFrame {
  const frame: GraphFrame = {
    id: crypto.randomUUID(),
    title,
    color,
    x: Math.round(x),
    y: Math.round(y),
    width: Math.max(MIN_FRAME_SIZE.width, Math.round(width)),
    height: Math.max(MIN_FRAME_SIZE.height, Math.round(height)),
  };
  for (const node of graph.nodes) {
    if (nodeIds.includes(node.id) || (isLoose(graph, node) && isInside(frame, node))) {
      putInto(node, frame);
    }
  }
  graph.frames.push(frame);
  return frame;
}

/** Around these nodes, which are in it from now on. */
export const addFrameAround = (
  graph: Graph,
  nodeIds: readonly string[],
  look: Pick<GraphFrame, 'title' | 'color'>,
): GraphFrame =>
  addFrame(
    graph,
    { ...look, ...frameAround(graph.nodes.filter(({ id }) => nodeIds.includes(id))) },
    nodeIds,
  );

/** Everything stays where it is. What is inside then belongs to it, unless it is in another one, and what is outside does not any more. */
export function resizeFrame(graph: Graph, id: string, box: Box): void {
  const frame = findFrame(graph, id);
  if (!frame) return;
  frame.x = Math.round(box.x);
  frame.y = Math.round(box.y);
  frame.width = Math.max(MIN_FRAME_SIZE.width, Math.round(box.width));
  frame.height = Math.max(MIN_FRAME_SIZE.height, Math.round(box.height));
  for (const node of graph.nodes) {
    if (node.frameId !== id && !isLoose(graph, node)) continue;
    putInto(node, isInside(frame, node) ? frame : null);
  }
}

/**
 * Moves nodes to a free place in a frame, which gets larger when it is full, or with null to the nearest free place outside of all frames. One that is there already stays
 * where it is.
 */
export function moveIntoFrame(graph: Graph, frameId: string | null, nodeIds: readonly string[]) {
  const frame = frameId === null ? null : findFrame(graph, frameId);
  if (frame === undefined) return;
  const moving = graph.nodes.filter(
    (node) => nodeIds.includes(node.id) && (findFrame(graph, node.frameId)?.id ?? null) !== frameId,
  );
  const others: Box[] = graph.nodes.filter((node) => !moving.includes(node));
  if (!frame) others.push(...graph.frames.map(withTitle));
  for (const node of moving) {
    const { width, height } = node;
    if (frame) {
      const place = findSpotInFrame(frame, others, node);
      Object.assign(frame, grownFor(frame, [{ ...place, width, height }]));
      Object.assign(node, place);
    } else {
      const middle = { x: node.x + width / 2, y: node.y + height / 2 };
      const { x, y } = findFreeCenter(others, middle, node);
      Object.assign(node, { x: Math.round(x - width / 2), y: Math.round(y - height / 2) });
    }
    putInto(node, frame);
    others.push(node);
  }
}
