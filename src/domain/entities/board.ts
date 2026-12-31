import { shownLines } from '../lines';
import type { ColorName, EditableTimestamps, Id, Priority, Timestamps } from './common';

export const NODE_SHAPES = [
  'rounded',
  'rectangle',
  'pill',
  'ellipse',
  'diamond',
  'hexagon',
] as const;
export type NodeShape = (typeof NODE_SHAPES)[number];

/** A manually arranged view of selected concepts, or a drawing. */
export interface Board extends EditableTimestamps {
  id: Id;
  name: string;
  description: string;
  topicIds: readonly Id[];
  /** The subpages of Boards that it was put on. */
  subpageIds: readonly Id[];
  priority: Priority;
  /** Global relationships the user chose not to draw on this board. */
  hiddenRelationshipIds: readonly Id[];
  /**
   * What makes it a drawing: the one that it shows and that belongs to it alone. Without any, it is a graph of concepts.
   * This never changes, and a drawing that is lost does not turn it into the other kind.
   */
  drawingIds: readonly Id[];
  /** Whether its drawing is a mindmap. It never changes either. */
  isMindmap: boolean;
}

/** The drawing of a board that is one; null for a graph of concepts. */
export const drawingOf = ({ drawingIds }: Pick<Board, 'drawingIds'>): Id | null =>
  drawingIds[0] ?? null;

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
  /** The frame that it was put into. It is only in there as long as its middle is: ask `frameOf`. */
  frameId: Id | null;
}

/** A titled area behind the concepts of one board. What is in it moves with it. */
export interface BoardFrame extends Timestamps {
  id: Id;
  boardId: Id;
  title: string;
  color: ColorName;
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEFAULT_NODE_SIZE = { width: 160, height: 42 } as const;
/** What the line breaks of a title need. Nothing without any: lines that are wrapped have always fitted somehow. */
export const heightOfLines = (title: string): number => {
  const lines = shownLines(title);
  return lines > 1 ? 10 + lines * 17 : 0;
};
/** The box as it is drawn. A title belongs to many boards, so its lines do not change what is stored for each of them. */
export const withRoomForLines = <T extends { height: number }>(box: T, title: string): T => {
  const height = heightOfLines(title);
  return height > box.height ? { ...box, height } : box;
};

/** Wide enough for the longest line of the title, within reason, and as high as its lines. */
export const suggestNodeSize = (title: string): { width: number; height: number } => {
  const longest = Math.max(...title.split('\n').map(({ length }) => length));
  const width = Math.min(230, Math.max(104, Math.round((longest * 7.3 + 36) / 4) * 4));
  return withRoomForLines({ width, height: 42 }, title);
};

export const MIN_NODE_SIZE = { width: 72, height: 32 } as const;

export const DEFAULT_FRAME_SIZE = { width: 480, height: 320 } as const;
export const MIN_FRAME_SIZE = { width: 120, height: 80 } as const;
