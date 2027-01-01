import type { Node } from '@xyflow/react';
import type { ColorName, Graph, Id, NodeShape } from '@/domain';
import type { ArrowEdge } from '@/features/graph-canvas';
import type { FrameNode } from './FrameView';
import type { Knowledge } from '../knowledge';
import { arrowsOn, existingConcept, wordsOf } from './knowledge';
import { asDrawn } from './sizes';

/** What a node shows. `type` instead of `interface` because React Flow needs an index signature. */
export type ThingData = {
  /** Its words with the breaks that they get in its width. */
  words: string;
  shape: NodeShape;
  color: ColorName | undefined;
  note: string;
  conceptId: Id | null;
  /** It leads to a concept that does not exist any more. */
  isLost: boolean;
  isWriting: boolean;
};
export type ThingNode = Node<ThingData, 'thing'>;
export type GraphCanvasNode = ThingNode | FrameNode;
export const isThing = (node: Pick<Node, 'type'>): node is ThingNode => node.type === 'thing';

interface Situation {
  writingId: string | null;
  selectedIds: ReadonlySet<string>;
  /** While a selection is drawn, frames are left out: it would touch them as soon as it begins in one. */
  isSelecting: boolean;
  alwaysShowsWords: boolean;
}

/** Turns a graph into what the canvas draws. Frames first, because React Flow needs them before what is in them, and larger ones before smaller ones. */
export function toCanvas(
  graph: Graph,
  knowledge: Knowledge,
  { writingId, selectedIds, isSelecting, alwaysShowsWords }: Situation,
): { nodes: GraphCanvasNode[]; edges: ArrowEdge[] } {
  const frames = new Map(graph.frames.map((frame) => [frame.id, frame]));
  const nodes: GraphCanvasNode[] = graph.frames
    .toSorted((a, b) => b.width * b.height - a.width * a.height)
    .map(({ id, x, y, width, height, title, color }) => ({
      id,
      type: 'frame',
      position: {
        x,
        y,
      },
      width,
      height,
      dragHandle: '.frame-handle',
      connectable: false,
      selectable: !isSelecting,
      data: {
        title,
        color,
      },
    }));
  for (const node of graph.nodes) {
    const isWriting = node.id === writingId;
    const {
      id,
      x,
      y,
      width,
      height,
      lines,
      shape,
      color,
      note = '',
      link,
    } = asDrawn(node, isWriting ? node.text : wordsOf(node, knowledge));
    const frame = frames.get(node.frameId ?? '');
    const conceptId = existingConcept(node, knowledge);
    nodes.push({
      id,
      type: 'thing',
      width,
      height,
      draggable: !isWriting,
      ...(frame && { parentId: frame.id }),
      position: {
        x: x - (frame?.x ?? 0),
        y: y - (frame?.y ?? 0),
      },
      data: {
        words: lines.join('\n'),
        shape,
        color,
        note,
        conceptId,
        isWriting,
        isLost: link !== undefined && conceptId === null,
      },
    });
  }
  const edges = arrowsOn(graph, knowledge).map(
    ({ id, from, to, isOwnWords, ...arrow }): ArrowEdge => ({
      id,
      type: 'arrow',
      source: from,
      target: to,
      data: {
        ...arrow,
        isActive: selectedIds.has(from) || selectedIds.has(to),
        showsWords: alwaysShowsWords || isOwnWords,
      },
    }),
  );
  return { nodes, edges };
}
