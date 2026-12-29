import { MIN_FRAME_SIZE, type BoardFrame, type BoardNode } from '../entities/board';
import type { Id } from '../entities/common';

type Size = Pick<BoardFrame, 'width' | 'height'>;
type Box = Pick<BoardFrame, 'x' | 'y'> & Size;

/** Between the border of a frame and what is in it, when the app decides about that. */
export const FRAME_PADDING = 24;
/** The title stands above the frame, where nothing else should be. */
export const FRAME_TITLE_HEIGHT = 28;
const GAP = 28;
const STEP = 14;

/** Whether the middle of a box is inside a frame. This is what "in the frame" means everywhere. */
export function isInside(frame: Box, box: Box): boolean {
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  return x >= frame.x && x <= frame.x + frame.width && y >= frame.y && y <= frame.y + frame.height;
}

/**
 * The frame that a node is in. The id alone does not decide: two computers can have moved the node and the frame at the same
 * moment, and an earlier version of the app moves nodes without knowing frames. So everybody sees what is drawn.
 */
export function frameOf(
  node: Pick<BoardNode, 'boardId' | 'frameId'> & Box,
  frames: { get: (id: Id) => BoardFrame | undefined },
): BoardFrame | null {
  const frame = node.frameId === null ? undefined : frames.get(node.frameId);
  return frame && frame.boardId === node.boardId && isInside(frame, node) ? frame : null;
}

/** Where something belongs that is put at this place. Of several frames, it is the smallest. */
export const frameAt = <F extends Box>(frames: readonly F[], box: Box): F | null =>
  frames
    .filter((frame) => isInside(frame, box))
    .toSorted((a, b) => a.width * a.height - b.width * b.height)[0] ?? null;

/** What is taken up by a frame, with its title. */
export const withTitle = ({ x, y, width, height }: Box): Box => ({
  x,
  y: y - FRAME_TITLE_HEIGHT,
  width,
  height: height + FRAME_TITLE_HEIGHT,
});

/** The smallest frame with all of these in it. */
export function frameAround(boxes: readonly Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x)) - FRAME_PADDING;
  const y = Math.min(...boxes.map((box) => box.y)) - FRAME_PADDING;
  const right = Math.max(...boxes.map((box) => box.x + box.width)) + FRAME_PADDING;
  const bottom = Math.max(...boxes.map((box) => box.y + box.height)) + FRAME_PADDING;
  return {
    x,
    y,
    width: Math.max(MIN_FRAME_SIZE.width, right - x),
    height: Math.max(MIN_FRAME_SIZE.height, bottom - y),
  };
}

/** The frame, larger if this is needed for these boxes, but never smaller. */
export function grownFor(frame: Box, boxes: readonly Box[]): Box {
  if (boxes.length === 0) return frame;
  const needed = frameAround(boxes);
  const [x, y] = [Math.min(frame.x, needed.x), Math.min(frame.y, needed.y)];
  return {
    x,
    y,
    width: Math.max(frame.x + frame.width, needed.x + needed.width) - x,
    height: Math.max(frame.y + frame.height, needed.y + needed.height) - y,
  };
}

/** The first place in a frame where a box covers nothing, row by row. It is below the frame when that is full. */
export function findSpotInFrame(
  frame: Box,
  others: readonly Box[],
  size: Size,
): Pick<Box, 'x' | 'y'> {
  const left = frame.x + FRAME_PADDING;
  const top = frame.y + FRAME_PADDING;
  const right = Math.max(left, frame.x + frame.width - FRAME_PADDING - size.width);
  const bottom = Math.max(top, ...others.map((other) => other.y + other.height + GAP));
  const isFree = (x: number, y: number) =>
    others.every(
      (other) =>
        x >= other.x + other.width + GAP ||
        other.x >= x + size.width + GAP ||
        y >= other.y + other.height + GAP ||
        other.y >= y + size.height + GAP,
    );
  for (let y = top; y < bottom; y += STEP) {
    for (let x = left; x <= right; x += STEP) if (isFree(x, y)) return { x, y };
  }
  return { x: left, y: bottom };
}
