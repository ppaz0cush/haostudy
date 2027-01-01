import type { Box, GraphNode, NodeShape } from '@/domain';
import { breakLines, measure } from '../text-lines';

export const TEXT = { size: 13, weight: 500, line: 17 } as const;
const MIN_WIDTH = 104;
const MAX_WIDTH = 230;
const MIN_HEIGHT = 42;
/** What is free beside the words, and above and below them together. */
const BESIDE = 24;
const ABOVE = 14;

/** How much of a shape its words can use. The corners of the others are cut off. */
const ROOM: Readonly<Record<NodeShape, { across: number; down: number }>> = {
  rounded: { across: 1, down: 1 },
  rectangle: { across: 1, down: 1 },
  pill: { across: 0.92, down: 1 },
  ellipse: { across: 0.8, down: 0.76 },
  hexagon: { across: 0.84, down: 1 },
  diamond: { across: 0.6, down: 0.56 },
};
/** A later version can have others. */
const roomOf = (shape: NodeShape) => ROOM[shape] ?? ROOM.rounded;

const widthOf = (text: string) => measure(text, TEXT.size, TEXT.weight);

interface Fitted {
  lines: readonly string[];
  /** What the words need at least. */
  height: number;
}
/** Measuring is what takes longest, and most nodes stay the same. */
const known = new Map<string, Fitted>();
const MOST_KNOWN = 5_000;

/** The words as they are shown in a node of this width. */
export function fit(text: string, width: number, shape: NodeShape): Fitted {
  const key = `${shape} ${width} ${text}`;
  const existing = known.get(key);
  if (existing) return existing;
  const { across, down } = roomOf(shape);
  const lines = breakLines(text, Math.max(12, width * across - BESIDE), widthOf);
  const fitted = { lines, height: Math.ceil((lines.length * TEXT.line + ABOVE) / down) };
  if (known.size > MOST_KNOWN) known.clear();
  known.set(key, fitted);
  return fitted;
}

/** How large a node is that nobody has given another size. */
export function suggestSize(text: string, shape: NodeShape): Pick<Box, 'width' | 'height'> {
  const { across } = roomOf(shape);
  const longest = Math.max(...text.split('\n').map(widthOf));
  const wanted = Math.ceil((longest + BESIDE + 2) / across / 4) * 4;
  const width = Math.min(Math.round(MAX_WIDTH / across), Math.max(MIN_WIDTH, wanted));
  return { width, height: Math.max(MIN_HEIGHT, fit(text, width, shape).height) };
}

/** As it is drawn: its words are always shown completely. */
export const asDrawn = (node: GraphNode, text = node.text): GraphNode & Fitted => {
  const { lines, height } = fit(text, node.width, node.shape);
  return { ...node, text, lines, height: Math.max(node.height, height) };
};

/** Which part of a node stays where it is when it gets another size. */
export type Staying = 'middle' | 'left' | 'right' | 'top' | 'bottom';

/**
 * Changes what decides about the size. A node that had the size that belongs to its words gets the one that belongs to the new ones. One that the user has made larger or
 * smaller keeps his.
 */
export function resizing(
  node: GraphNode,
  before: string,
  change: () => void,
  staying: Staying = 'middle',
): void {
  const old = suggestSize(before, node.shape);
  const isHis = node.width !== old.width || node.height !== old.height;
  change();
  if (isHis) return;
  const { width, height } = suggestSize(node.text, node.shape);
  const [right, down] = [node.width - width, node.height - height];
  node.x = Math.round(node.x + right * (staying === 'left' ? 0 : staying === 'right' ? 1 : 0.5));
  node.y = Math.round(node.y + down * (staying === 'top' ? 0 : staying === 'bottom' ? 1 : 0.5));
  Object.assign(node, { width, height });
}
