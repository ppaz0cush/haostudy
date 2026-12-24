import type { Edge, Node } from '@xyflow/react';
import type { ColorName, Id, LineStyle, NodeShape } from '@/domain';

/** What a node shows. `type` instead of `interface` because React Flow needs an index signature. */
export type ConceptNodeData = {
  /** The id of the question when this is one. */
  conceptId: Id;
  /** The question an exploration starts from. */
  isQuestion?: boolean;
  title: string;
  color: ColorName;
  shape: NodeShape;
  hasDocument: boolean;
  /** Dimmed while something else is in focus. */
  dimmed: boolean;
  /** The concept a focus or an exploration starts from. */
  isFocus: boolean;
  /** Shown temporarily; not part of the board. */
  suggested: boolean;
  /** Connected concepts that are not visible. Null hides the counter. */
  more: number | null;
};
export type ConceptNode = Node<ConceptNodeData, 'concept'>;

export type RelationshipEdgeData = {
  label: string;
  color: ColorName;
  line: LineStyle;
  directed: boolean;
  bend: number;
  dimmed: boolean;
  /** Emphasized with its label, because one of its ends is selected. */
  active: boolean;
  showLabel: boolean;
};
export type RelationshipEdge = Edge<RelationshipEdgeData, 'relationship'>;
