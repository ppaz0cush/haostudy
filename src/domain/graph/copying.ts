import { withTitle } from '../queries/frames';
import type { Adjacency } from '../queries/graph';
import { around, findFreeCenter } from '../queries/placement';
import { setHidden } from './editing';
import { findFrame, putInto, settle } from './frames';
import { conceptNodes, conceptOfNode, type Graph, type Point } from './graph';
import { hiddenLinesOn } from './lines';

/** These nodes and frames with everything that belongs to them: what is in the frames, the arrows between them, and which lines are hidden. */
export function copyPart(graph: Graph, ids: readonly string[], adjacency: Adjacency): Graph {
  const chosen = new Set(ids);
  const nodes = graph.nodes.filter(
    ({ id, frameId }) => chosen.has(id) || (frameId !== undefined && chosen.has(frameId)),
  );
  const copied = new Set(nodes.map(({ id }) => id));
  const part = structuredClone({
    nodes,
    arrows: graph.arrows.filter(({ from, to }) => copied.has(from) && copied.has(to)),
    frames: graph.frames.filter(({ id }) => chosen.has(id)),
    hiddenLineIds: graph.hiddenLineIds,
  });
  return {
    ...part,
    hiddenLineIds: hiddenLinesOn(part, adjacency).map(({ relationship }) => relationship.id),
  };
}

export interface PastedPart {
  /** The nodes and frames that are new. */
  added: string[];
  /** The nodes of concepts that are on the graph already. They stay where they are, and arrows of the copy lead to them. */
  present: string[];
}

/** Puts a copy around this place, or as near to it as it covers nothing. */
export function pastePart(graph: Graph, part: Graph, center: Point): PastedPart {
  const known = conceptNodes(graph);
  const names = new Map<string, string>();
  const present: string[] = [];
  const copy = structuredClone(part);
  const nodes = copy.nodes.filter((node) => {
    const existing = known.get(conceptOfNode(node) ?? '');
    names.set(node.id, existing?.id ?? crypto.randomUUID());
    if (existing) present.push(existing.id);
    return !existing;
  });
  const { frames } = copy;
  for (const { id } of frames) names.set(id, crypto.randomUUID());
  if (nodes.length + frames.length === 0) return { added: [], present };

  const group = around([...nodes, ...frames.map(withTitle)]);
  // Something that is put into a frame may be in front of it, but another frame may not.
  const obstacles = [...graph.nodes, ...(frames.length > 0 ? graph.frames.map(withTitle) : [])];
  const free = findFreeCenter(obstacles, center, group);
  const right = Math.round(free.x - group.x - group.width / 2);
  const down = Math.round(free.y - group.y - group.height / 2);
  for (const one of [...nodes, ...frames]) {
    one.id = names.get(one.id)!;
    one.x += right;
    one.y += down;
  }
  graph.frames.push(...frames);
  for (const node of nodes) {
    const frame = findFrame({ frames }, names.get(node.frameId ?? ''));
    if (frame) putInto(node, frame);
    else settle(graph, node);
    graph.nodes.push(node);
  }
  for (const arrow of copy.arrows) {
    const [from, to] = [names.get(arrow.from)!, names.get(arrow.to)!];
    if (graph.arrows.some((one) => one.from === from && one.to === to)) continue;
    graph.arrows.push({ ...arrow, id: crypto.randomUUID(), from, to });
  }
  if (present.length === 0) setHidden(graph, copy.hiddenLineIds, true);
  return { added: [...nodes, ...frames].map(({ id }) => id), present };
}
