import type { Edge, Node, NodeChangeset } from '@xyflow/react';
import { useEffect, useRef, useState } from 'react';
import type { Id } from '@/domain';
import { positionOf } from './positions';

/** Keeps the previous object for everything that did not change, so only real changes render. */
function reuseUnchanged<T extends { id: string }>(
  next: readonly T[],
  previous: readonly T[],
  isSame: (a: T, b: T) => boolean,
): T[] {
  const byId = new Map(previous.map((item) => [item.id, item]));
  let changed = next.length !== previous.length;
  const result = next.map((item, index) => {
    const old = byId.get(item.id);
    const kept = old && isSame(old, item) ? old : item;
    if (kept !== previous[index]) changed = true;
    return kept;
  });
  return changed ? result : (previous as T[]);
}

const shallowEqual = (a: object, b: object): boolean => {
  const keys = Object.keys(a) as (keyof typeof a)[];
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
};

const isSameEdge = (a: Edge, b: Edge): boolean =>
  a.source === b.source &&
  a.target === b.target &&
  a.selected === b.selected &&
  shallowEqual(a.data ?? {}, b.data ?? {});

const isSameNode = (a: Node, b: Node): boolean =>
  a.parentId === b.parentId &&
  a.selectable === b.selectable &&
  a.position.x === b.position.x &&
  a.position.y === b.position.y &&
  a.width === b.width &&
  a.height === b.height &&
  a.selected === b.selected &&
  a.dragging === b.dragging &&
  a.connectable === b.connectable &&
  shallowEqual(a.data, b.data);

/** Takes over new data but keeps what only the canvas knows: selection, drag and measurements. */
function mergeNodes<N extends Node>(
  next: readonly N[],
  current: readonly N[],
  select: ReadonlySet<string> | null,
): N[] {
  const byId = new Map(current.map((node) => [node.id, node]));
  const nextById = new Map(next.map((node) => [node.id, node]));
  /** While it is dragged it stays under the pointer, also when its frame has gone or changed meanwhile. */
  const draggedTo = (old: N, node: N) => {
    if (old.parentId === node.parentId) return old.position;
    const { x, y } = positionOf(old, (id) => byId.get(id));
    const from = positionOf({ ...node, position: { x: 0, y: 0 } }, (id) => nextById.get(id));
    return { x: x - from.x, y: y - from.y };
  };
  const merged = next.map((node) => {
    const old = byId.get(node.id);
    const selected = select ? select.has(node.id) : (old?.selected ?? false);
    if (!old) return { ...node, selected };
    return {
      ...node,
      selected,
      measured: old.measured,
      dragging: old.dragging,
      position: old.dragging ? draggedTo(old, node) : node.position,
    };
  });
  return reuseUnchanged(merged, current, isSameNode);
}

/**
 * The canvas works on its own copy of the nodes, so dragging does not touch stored data until
 * it ends. Whenever stored data changes, the copy is updated during the same render.
 */
export function useCanvasState<N extends Node, E extends Edge>(graph: { nodes: N[]; edges: E[] }) {
  const [nodes, setNodes] = useState(graph.nodes);
  const [edges, setEdges] = useState(graph.edges);
  const [seen, setSeen] = useState(graph);
  const [toSelect, setToSelect] = useState<ReadonlySet<string> | null>(null);
  /** For `select`. It would be another function in every frame of a drag otherwise, and everything on the canvas would be drawn again. */
  const shown = useRef(nodes);
  useEffect(() => {
    shown.current = nodes;
  });

  if (seen.nodes !== graph.nodes || seen.edges !== graph.edges) {
    setSeen(graph);
    setNodes((current) => mergeNodes(graph.nodes, current, toSelect));
    setEdges((current) => reuseUnchanged(graph.edges, current, isSameEdge));
    if (toSelect) setToSelect(null);
  }

  return {
    nodes,
    edges,
    onNodesChange: (changes: NodeChangeset<N>) => setNodes((current) => changes.applyTo(current)),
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
      const isShown = (id: Id) => shown.current.some((node) => node.id === id);
      if (!nodeIds.every(isShown)) setToSelect(wanted);
    },
  };
}
