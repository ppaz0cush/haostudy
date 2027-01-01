import { conceptOfLink, readGraph, type Graph, type GraphNode, type JsonValue } from '@/domain';
import { SPACE } from '@/shared/config/space';
import { suggestSize } from './sizes';

const TYPE = 'application/x-haostudy-graph';
/** Every line becomes a node. A whole book would only slow down the graph. */
const MOST_PASTED = 300;

/** For another graph with everything about it, and for other programs as words. `part` has the present names. */
export function copyTo(data: DataTransfer, part: Graph): void {
  data.setData(TYPE, JSON.stringify({ space: SPACE, part }));
  data.setData('text/plain', part.nodes.map(({ text }) => text).join('\n'));
}

/** Other websites can write into the clipboard as well, so only what a graph can have is taken over. */
export function readPasted(data: DataTransfer): Graph | 'too much' | null {
  const own = data.getData(TYPE);
  try {
    if (own) return readOwn(JSON.parse(own) as { space: string; part: JsonValue });
  } catch {
    // As if it came from another program.
  }
  const lines = data
    .getData('text/plain')
    .split(/\r?\n/)
    .filter((line) => line.trim());
  if (lines.length > MOST_PASTED) return 'too much';
  if (lines.length === 0) return null;
  let y = 0;
  const nodes = lines.map((line): GraphNode => {
    const text = line.trim();
    const size = suggestSize(text, 'rounded');
    const node = { id: crypto.randomUUID(), text, x: -size.width / 2, y, ...size };
    y += size.height + 20;
    return { ...node, shape: 'rounded' };
  });
  return { nodes, arrows: [], frames: [], hiddenLineIds: [] };
}

function readOwn({ space, part }: { space: string; part: JsonValue }): Graph {
  const graph = readGraph(part);
  const boxes = [...graph.nodes, ...graph.frames];
  const isRight =
    graph.nodes.every(({ text }) => typeof text === 'string') &&
    boxes.every((box) =>
      [box.x, box.y, box.width, box.height].every((value) => Number.isFinite(value)),
    );
  if (!isRight) throw new Error('Not written by this app');
  for (const node of graph.nodes) {
    if (!node.link) continue;
    // Tech and Life have nothing in common, so what is a concept there is only its name here.
    if (space === SPACE && conceptOfLink(node.link)) continue;
    delete node.link;
    delete node.isNamed;
  }
  return graph;
}
