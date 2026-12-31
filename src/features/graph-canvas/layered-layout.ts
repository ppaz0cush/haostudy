import type { LayoutLink, LayoutNode } from '@/domain';
import type { Point } from '@/shared/lib/edge-geometry';

/** Arranges directed graphs in layers, e.g. causes above effects. Dagre loads on first use. */
export async function layeredLayout(
  nodes: readonly LayoutNode[],
  links: readonly LayoutLink[],
): Promise<Map<string, Point>> {
  const { Graph, layout } = await import('@dagrejs/dagre');
  const graph = new Graph();
  graph.setGraph({ rankdir: 'TB', nodesep: 32, ranksep: 74, marginx: 0, marginy: 0 });
  graph.setDefaultEdgeLabel(() => ({}));
  for (const { id, width, height } of nodes) graph.setNode(id, { width, height });
  for (const { source, target } of links) graph.setEdge(source, target);
  layout(graph);
  return new Map(
    nodes.map(({ id, width, height }) => {
      const { x = 0, y = 0 } = graph.node(id) as Partial<Point>;
      return [id, { x: Math.round(x - width / 2), y: Math.round(y - height / 2) }];
    }),
  );
}
