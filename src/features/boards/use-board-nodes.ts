import type { NodeChangeset } from '@xyflow/react';
import { useState } from 'react';
import type { Id } from '@/domain';
import {
  isSameEdge,
  reuseUnchanged,
  shallowEqual,
  type ConceptNode,
  type RelationshipEdge,
} from '@/features/graph-canvas';

const isSameNode = (a: ConceptNode, b: ConceptNode): boolean =>
  a.position.x === b.position.x &&
  a.position.y === b.position.y &&
  a.width === b.width &&
  a.height === b.height &&
  a.selected === b.selected &&
  a.dragging === b.dragging &&
  a.connectable === b.connectable &&
  shallowEqual(a.data, b.data);

/** Takes over new data but keeps what only the canvas knows: selection, drag and measurements. */
function mergeNodes(
  next: readonly ConceptNode[],
  current: readonly ConceptNode[],
  select: ReadonlySet<string> | null,
): ConceptNode[] {
  const byId = new Map(current.map((node) => [node.id, node]));
  const merged = next.map((node) => {
    const old = byId.get(node.id);
    const selected = select ? select.has(node.id) : (old?.selected ?? false);
    if (!old) return { ...node, selected };
    return {
      ...node,
      selected,
      measured: old.measured,
      dragging: old.dragging,
      position: old.dragging ? old.position : node.position,
    };
  });
  return reuseUnchanged(merged, current, isSameNode);
}

/**
 * The canvas works on its own copy of the nodes, so dragging does not touch stored data until
 * it ends. Whenever stored data changes, the copy is updated during the same render.
 */
export function useCanvasState(graph: { nodes: ConceptNode[]; edges: RelationshipEdge[] }) {
  const [nodes, setNodes] = useState(graph.nodes);
  const [edges, setEdges] = useState(graph.edges);
  const [seen, setSeen] = useState(graph);
  const [toSelect, setToSelect] = useState<ReadonlySet<string> | null>(null);

  if (seen.nodes !== graph.nodes || seen.edges !== graph.edges) {
    setSeen(graph);
    setNodes((current) => mergeNodes(graph.nodes, current, toSelect));
    setEdges((current) => reuseUnchanged(graph.edges, current, isSameEdge));
    if (toSelect) setToSelect(null);
  }

  return {
    nodes,
    edges,
    onNodesChange: (changes: NodeChangeset<ConceptNode>) =>
      setNodes((current) => changes.applyTo(current)),
    /** Selects exactly these nodes, including ones that are about to appear. */
    select: (nodeIds: readonly Id[]) => {
      const wanted = new Set(nodeIds);
      setNodes((current) =>
        current.map((node) =>
          Boolean(node.selected) === wanted.has(node.id)
            ? node
            : { ...node, selected: wanted.has(node.id) },
        ),
      );
      if (nodeIds.some((id) => !nodes.some((node) => node.id === id))) setToSelect(wanted);
    },
  };
}
