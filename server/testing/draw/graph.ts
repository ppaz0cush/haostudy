import {
  addArrow,
  conceptNodes,
  findFrame,
  findNode,
  moveTo,
  pointTo,
  readGraph,
  removeFrom,
  resizeFrame,
  resizeNode,
  restyle,
  setNodeText,
  setNoteOn,
  settle,
  suggestNodeSize,
  turnIntoLines,
  writeGraph,
  type JsonValue,
} from '@/domain';
import { ApiError } from '../../http/errors';
import type { WorkingCopy } from '../../shared/working-copy';
import {
  boxOfFrame,
  inRows,
  isArrow,
  isFrame,
  isNode,
  kindOf,
  requireEnds,
  targetOf,
  type Order,
} from './things';

/** Draws on a knowledge graph with what the app itself uses. An arrow between two concepts becomes a line. */
export function drawOnGraph(scene: JsonValue, { things, remove }: Order, copy: WorkingCopy) {
  const graph = readGraph(scene);
  removeFrom(graph, remove);

  const nodes = things.filter(isNode);
  const added = nodes
    .filter(({ id }) => !findNode(graph, id))
    .map((one) => ({ ...suggestNodeSize(one.words ?? targetOf(one, copy)?.title ?? ''), ...one }));
  for (const { id, x, y, width, height } of inRows(added, [...graph.nodes, ...graph.frames])) {
    graph.nodes.push({ id, text: '', x, y, width, height, shape: 'rounded' });
  }
  for (const one of nodes) {
    const node = findNode(graph, one.id)!;
    const { x = node.x, y = node.y, width = node.width, height = node.height } = one;
    if (one.words !== undefined) setNodeText(node, one.words);
    const target = targetOf(one, copy);
    if (target) {
      const other = conceptNodes(graph).get(target.id);
      if (other && other !== node) {
        throw new ApiError(
          'bad_request',
          `"${target.title}" is on this graph already, as "${other.id}". A concept is on a graph once`,
        );
      }
      pointTo(node, target.link, target.title);
    }
    if (one.note !== undefined) setNoteOn(graph, one.id, one.note);
    restyle(graph, [one.id], one);
    resizeNode(graph, one.id, { x, y, width, height });
  }

  for (const one of things.filter(isFrame)) {
    const present = findFrame(graph, one.id);
    if (present) {
      const { x = present.x, y = present.y } = one;
      moveTo(graph, [{ id: one.id, x, y }]);
      const { width = present.width, height = present.height } = one;
      resizeFrame(graph, one.id, { x, y, width, height });
      if (one.words !== undefined) present.title = one.words;
    } else {
      const inside = things.flatMap(({ id, inside: frame }) =>
        frame === one.id ? (findNode(graph, id) ?? []) : [],
      );
      const look = { id: one.id, title: one.words ?? '', color: 'blue' } as const;
      graph.frames.push({ ...look, ...boxOfFrame(one, inside) });
    }
    restyle(graph, [one.id], one);
  }
  for (const node of graph.nodes) settle(graph, node);

  for (const one of things.filter(isArrow)) {
    const typeId = kindOf(one, copy);
    let arrow = graph.arrows.find(({ id }) => id === one.id);
    if (!arrow) {
      const ends = requireEnds(one, (id) => findNode(graph, id) !== undefined);
      arrow = addArrow(graph, ends)!;
      arrow.id = one.id;
    }
    if (one.words !== undefined) Object.assign(arrow, typeId ? { typeId } : { text: one.words });
    if (one.note !== undefined) setNoteOn(graph, one.id, one.note);
  }
  turnIntoLines(copy, graph);
  return writeGraph(graph);
}
