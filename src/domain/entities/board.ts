import type { ColorName, EditableTimestamps, Id, Timestamps } from './common';

export const NODE_SHAPES = [
  'rounded',
  'rectangle',
  'pill',
  'ellipse',
  'diamond',
  'hexagon',
] as const;
export type NodeShape = (typeof NODE_SHAPES)[number];

/** A manually arranged view of selected concepts. */
export interface Board extends EditableTimestamps {
  id: Id;
  name: string;
  description: string;
  topicIds: readonly Id[];
  /** Global relationships the user chose not to draw on this board. */
  hiddenRelationshipIds: readonly Id[];
}

/**
 * One concept's appearance on one board. A concept has at most one node per board, and each
 * board keeps its own position and style.
 */
export interface BoardNode extends Timestamps {
  id: Id;
  boardId: Id;
  conceptId: Id;
  x: number;
  y: number;
  width: number;
  height: number;
  shape: NodeShape;
  /** Null follows the color of the concept's first topic. */
  color: ColorName | null;
}

export const DEFAULT_NODE_SIZE = { width: 160, height: 42 } as const;
/** Wide enough for the title on one line, within reason. */
export const suggestNodeSize = (title: string): { width: number; height: number } => ({
  width: Math.min(230, Math.max(104, Math.round((title.length * 7.3 + 36) / 4) * 4)),
  height: 42,
});

export const MIN_NODE_SIZE = { width: 72, height: 32 } as const;
