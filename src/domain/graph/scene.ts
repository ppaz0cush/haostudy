import { DEFAULT_FRAME_SIZE, DEFAULT_NODE_SIZE, type JsonValue } from '../entities';
import { linesOfWords } from '../words-on-drawing';
import type { Graph, GraphArrow, GraphFrame, GraphNode } from './graph';

const NODE = { text: '', x: 0, y: 0, ...DEFAULT_NODE_SIZE, shape: 'rounded' } as const;
const FRAME = { title: '', x: 0, y: 0, ...DEFAULT_FRAME_SIZE, color: 'gray' } as const;

/**
 * Whatever is stored, nothing of it is left out: what a later version has added stays, and so does an arrow of which one end is gone, although nobody can draw it. What is
 * missing by mistake gets what something new would have.
 */
export function readGraph(scene: JsonValue): Graph {
  const {
    nodes = [],
    arrows = [],
    frames = [],
    hiddenLineIds = [],
    ...rest
  } = (scene ?? {}) as unknown as Partial<Graph>;
  return {
    ...rest,
    nodes: nodes.map((node): GraphNode => ({ ...NODE, ...node })),
    arrows: arrows.map((arrow): GraphArrow => ({ ...arrow, text: arrow.text ?? '' })),
    frames: frames.map((frame): GraphFrame => ({ ...FRAME, ...frame })),
    hiddenLineIds,
  };
}

/** Null as long as there is nothing on it. */
export function writeGraph(graph: Graph): JsonValue {
  if (graph.nodes.length + graph.arrows.length + graph.frames.length === 0) return null;
  // Without the properties that are undefined, as it will be when it comes back.
  return JSON.parse(JSON.stringify(graph)) as JsonValue;
}

/** All words on it, also those of notes. */
export const wordsOnGraph = ({ nodes, arrows, frames }: Graph): string =>
  linesOfWords([...frames.map(({ title }) => ({ text: title })), ...nodes, ...arrows]);
