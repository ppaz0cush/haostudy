import { conceptOfLink } from '../document/links';
import { suggestNodeSize, type ColorName, type Id, type NodeShape } from '../entities';

export interface Point {
  x: number;
  y: number;
}

export interface Box extends Point {
  width: number;
  height: number;
}

/** One thing on a knowledge graph: only text, or something that leads to a concept. */
export interface GraphNode extends Box {
  id: string;
  /** Of one that is called like its concept, the title from when the graph was changed last. */
  text: string;
  /** The address of a concept, as in a text. */
  link?: string;
  /** Shows the present title of its concept, because the user has written nothing of his own. */
  isNamed?: boolean;
  /** Markdown with the few things that a note can have. Left out when there is none. */
  note?: string;
  shape: NodeShape;
  /** Left out, it has none: colors belong to the user, so a concept does not get one by itself. */
  color?: ColorName;
  /** The frame that it is in. As good as none when there is no such frame. */
  frameId?: string;
}

/** Only drawn, because at least one end is only text. Between two concepts, it would be a line (`lines.ts`). */
export interface GraphArrow {
  id: string;
  from: string;
  to: string;
  /** His own words. */
  text: string;
  /** The kind of line that it becomes one day. Its name is shown while there are no words. */
  typeId?: Id;
  note?: string;
}

/** A titled area behind nodes. What is in it moves with it. */
export interface GraphFrame extends Box {
  id: string;
  title: string;
  color: ColorName;
}

/** Lines between its concepts are not in it: they are everywhere the same, and appear by themselves. */
export interface Graph {
  nodes: GraphNode[];
  arrows: GraphArrow[];
  frames: GraphFrame[];
  /** Lines that the user does not want to see here. */
  hiddenLineIds: Id[];
}

/** With its middle at this place. Whoever can measure the words says how large it has to be. */
export const createNode = (
  text: string,
  center: Point,
  {
    shape = 'rounded',
    size = suggestNodeSize(text),
  }: { shape?: NodeShape; size?: Pick<Box, 'width' | 'height'> } = {},
): GraphNode => ({
  id: crypto.randomUUID(),
  text,
  x: Math.round(center.x - size.width / 2),
  y: Math.round(center.y - size.height / 2),
  width: size.width,
  height: size.height,
  shape,
});

/** Works on a copy, so that every earlier state stays for undo. */
export function changeGraph(graph: Graph, change: (copy: Graph) => void): Graph {
  const copy = structuredClone(graph);
  change(copy);
  return copy;
}

export const findNode = ({ nodes }: Pick<Graph, 'nodes'>, id: string | null) =>
  nodes.find((node) => node.id === id);

export const conceptOfNode = ({ link }: Pick<GraphNode, 'link'>): Id | null =>
  link ? conceptOfLink(link) : null;

/** The nodes that lead to concepts. The app lets a concept be on a graph only once; if it is not, the first node counts. */
export function conceptNodes({ nodes }: Pick<Graph, 'nodes'>): Map<Id, GraphNode> {
  const found = new Map<Id, GraphNode>();
  for (const node of nodes) {
    const conceptId = conceptOfNode(node);
    if (conceptId && !found.has(conceptId)) found.set(conceptId, node);
  }
  return found;
}
