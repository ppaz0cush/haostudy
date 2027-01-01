import { MIN_NODE_SIZE, type ColorName, type Id, type NodeShape } from '../entities';
import type { Arrangement } from '../queries/frame-layout';
import { findFrame, nodesInFrame, putInto, settle } from './frames';
import {
  conceptNodes,
  conceptOfNode,
  findNode,
  type Box,
  type Graph,
  type GraphArrow,
  type GraphNode,
  type Point,
} from './graph';

/*
 * What can be done with a graph. Everything here changes the one that it gets, so it is called within `changeGraph`. Ids belong to nodes, arrows or frames, and one that is not
 * there is left alone.
 */

/** It is in the frame that is there. */
export function addNode(graph: Graph, node: GraphNode): void {
  settle(graph, node);
  graph.nodes.push(node);
}

/** Words of his own. Its concept keeps its name. */
export function setNodeText(node: GraphNode, text: string): void {
  node.text = text;
  delete node.isNamed;
}

/** A node, or a branch of a mindmap. It shows the name of the concept when nothing else was written on it. */
export function pointTo(
  node: Partial<Pick<GraphNode, 'link' | 'isNamed'>> & Pick<GraphNode, 'text'>,
  link: string,
  title: string,
): void {
  const isNamed = node.isNamed || !node.text.trim() || node.text.trim() === title.trim();
  node.link = link;
  if (isNamed) Object.assign(node, { text: title, isNamed });
  else delete node.isNamed;
}

/** An empty one takes it away. */
export function setNoteOn(graph: Graph, id: string, note: string): void {
  for (const one of [...graph.nodes, ...graph.arrows]) {
    if (one.id !== id) continue;
    if (note.trim()) one.note = note;
    else delete one.note;
  }
}

/** The one that goes this way already, or a new one. Null between something and itself. */
export function addArrow(
  graph: Graph,
  { from, to, text = '', typeId }: Pick<GraphArrow, 'from' | 'to'> & Partial<GraphArrow>,
): GraphArrow | null {
  if (from === to || !findNode(graph, from) || !findNode(graph, to)) return null;
  const existing = graph.arrows.find((arrow) => arrow.from === from && arrow.to === to);
  if (existing) return existing;
  const arrow = { id: crypto.randomUUID(), from, to, text, ...(typeId && { typeId }) };
  graph.arrows.push(arrow);
  return arrow;
}

/** With the arrows that end there. What is in a frame stays. */
export function removeFrom(graph: Graph, ids: readonly string[]): void {
  const doomed = new Set(ids);
  graph.nodes = graph.nodes.filter(({ id }) => !doomed.has(id));
  graph.frames = graph.frames.filter(({ id }) => !doomed.has(id));
  graph.arrows = graph.arrows.filter(
    ({ id, from, to }) => !doomed.has(id) && !doomed.has(from) && !doomed.has(to),
  );
  for (const node of graph.nodes) {
    if (node.frameId && doomed.has(node.frameId)) delete node.frameId;
  }
}

/** Brings back what was removed, as it was before, also when something else was done since. */
export function putBack(graph: Graph, before: Graph, ids: readonly string[]): void {
  const wanted = new Set(ids);
  const isMissing = ({ id }: { id: string }) =>
    ![...graph.nodes, ...graph.frames, ...graph.arrows].some((one) => one.id === id);
  const { nodes, frames, arrows } = structuredClone(before);
  graph.frames.push(...frames.filter((frame) => wanted.has(frame.id) && isMissing(frame)));
  const known = conceptNodes(graph);
  graph.nodes.push(
    ...nodes.filter(
      (node) => wanted.has(node.id) && isMissing(node) && !known.has(conceptOfNode(node) ?? ''),
    ),
  );
  for (const node of nodes) {
    const present = findNode(graph, node.id);
    if (present && !present.frameId && node.frameId && wanted.has(node.frameId)) {
      settle(graph, present);
    }
  }
  graph.arrows.push(
    ...arrows.filter(
      (arrow) =>
        isMissing(arrow) &&
        [arrow.id, arrow.from, arrow.to].some((id) => wanted.has(id)) &&
        findNode(graph, arrow.from) &&
        findNode(graph, arrow.to),
    ),
  );
}

export type Place = Point & { id: string };

/** What is in a frame goes along with it, and a node belongs to the frame where it is put. */
export function moveTo(graph: Graph, places: readonly Place[]): void {
  const wanted = new Map(places.map((place) => [place.id, place]));
  for (const frame of graph.frames) {
    const place = wanted.get(frame.id);
    if (!place) continue;
    const [right, down] = [Math.round(place.x) - frame.x, Math.round(place.y) - frame.y];
    for (const node of nodesInFrame(graph, frame.id)) {
      if (wanted.has(node.id)) continue;
      node.x += right;
      node.y += down;
    }
    frame.x += right;
    frame.y += down;
  }
  for (const node of graph.nodes) {
    const place = wanted.get(node.id);
    if (!place) continue;
    node.x = Math.round(place.x);
    node.y = Math.round(place.y);
    settle(graph, node);
  }
}

export function resizeNode(graph: Graph, id: string, box: Box): void {
  const node = findNode(graph, id);
  if (!node) return;
  node.x = Math.round(box.x);
  node.y = Math.round(box.y);
  node.width = Math.max(MIN_NODE_SIZE.width, Math.round(box.width));
  node.height = Math.max(MIN_NODE_SIZE.height, Math.round(box.height));
  settle(graph, node);
}

/** Of a frame, only the color, and it always has one. */
export function restyle(
  graph: Graph,
  ids: readonly string[],
  { shape, color }: { shape?: NodeShape; color?: ColorName | null },
): void {
  for (const node of graph.nodes) {
    if (!ids.includes(node.id)) continue;
    if (shape) node.shape = shape;
    if (color) node.color = color;
    else if (color === null) delete node.color;
  }
  for (const frame of graph.frames) {
    if (ids.includes(frame.id) && color !== undefined) frame.color = color ?? 'gray';
  }
}

/** Puts everything where a layout wants it. Nothing changes its frame by that. */
export function arrange(graph: Graph, { nodes, frames }: Arrangement): void {
  for (const { id, ...box } of frames) Object.assign(findFrame(graph, id) ?? {}, box);
  for (const { id, x, y, frameId } of nodes) {
    const node = findNode(graph, id);
    if (!node) continue;
    Object.assign(node, { x, y });
    putInto(node, findFrame(graph, frameId));
  }
}

export const ALIGNMENTS = ['left', 'center', 'right', 'top', 'middle', 'bottom'] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

/** Along the edge, or the middle, of all of them together. */
export function alignedPlaces(boxes: readonly (Box & { id: string })[], how: Alignment): Place[] {
  const left = Math.min(...boxes.map(({ x }) => x));
  const right = Math.max(...boxes.map(({ x, width }) => x + width));
  const top = Math.min(...boxes.map(({ y }) => y));
  const bottom = Math.max(...boxes.map(({ y, height }) => y + height));
  return boxes.map(({ id, x, y, width, height }) => {
    switch (how) {
      case 'left':
        return { id, x: left, y };
      case 'center':
        return { id, x: (left + right - width) / 2, y };
      case 'right':
        return { id, x: right - width, y };
      case 'top':
        return { id, x, y: top };
      case 'middle':
        return { id, x, y: (top + bottom - height) / 2 };
      case 'bottom':
        return { id, x, y: bottom - height };
    }
  });
}

/** With the same space between all of them. The first and the last one stay. */
export function spreadPlaces(
  boxes: readonly (Box & { id: string })[],
  direction: 'across' | 'down',
): Place[] {
  const [start, length] =
    direction === 'across' ? (['x', 'width'] as const) : (['y', 'height'] as const);
  const sorted = boxes.toSorted((a, b) => a[start] - b[start]);
  const [first, last] = [sorted[0], sorted.at(-1)];
  if (!first || !last) return [];
  const taken = sorted.reduce((sum, box) => sum + box[length], 0);
  const gap = (last[start] + last[length] - first[start] - taken) / (sorted.length - 1 || 1);
  let next = first[start];
  return sorted.map((box) => {
    const place = { id: box.id, x: box.x, y: box.y, [start]: next };
    next += box[length] + gap;
    return place;
  });
}

export function setHidden(graph: Graph, lineIds: readonly Id[], isHidden: boolean): void {
  const others = graph.hiddenLineIds.filter((id) => !lineIds.includes(id));
  graph.hiddenLineIds = isHidden ? [...others, ...lineIds] : others;
}
