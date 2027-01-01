import { z } from '@hono/zod-openapi';
import { COLORS, frameAround, NODE_SHAPES, type Box, type Id } from '@/domain';
import { ApiError } from '../../http/errors';
import { requireRecord } from '../../shared/references';
import type { WorkingCopy } from '../../shared/working-copy';

/** One thing that an AI draws. Flat, and the same for every kind of drawing. */
export const thingSchema = z.strictObject({
  id: z.string().meta({
    description:
      'A name of your own. If something on the drawing has it already, only what you send of that is changed',
  }),
  type: z.enum(['node', 'text', 'frame', 'arrow']).optional().meta({
    description:
      'A node if it is left out: of a mindmap a branch, in Excalidraw a shape. text: words without a shape, in Excalidraw only. A mindmap has no frames',
  }),
  words: z.string().optional().meta({
    description:
      'What is written on it. Of a frame: its name. On an arrow, the name of a kind of line makes it one of this kind. A node without words is called like its concept',
  }),
  concept: z.string().optional().meta({
    description: 'The id or address of a concept that exists, to which a node points',
  }),
  note: z.string().optional().meta({
    description: 'The note on it, in Markdown. An empty one takes it away',
  }),
  color: z.enum(COLORS).optional(),
  shape: z.enum(NODE_SHAPES).optional().meta({
    description: 'Of a node. Excalidraw has only rectangle, ellipse and diamond',
  }),
  x: z.number().optional().meta({
    description: 'Without a place, nodes stand in rows. A mindmap arranges itself',
  }),
  y: z.number().optional(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  inside: z.string().optional().meta({
    description:
      'The `id` of the frame around a node. A frame without a place is as large as needed',
  }),
  below: z.string().optional().meta({
    description:
      'In a mindmap: the `id` of the branch above it, which has to come before it. The middle if it is left out. A branch that is there already moves',
  }),
  from: z.string().optional().meta({
    description:
      'Of a new arrow: where it begins. One that is there keeps its ends. Between two nodes that point to concepts, it becomes a line, which is everywhere the same, except in Excalidraw',
  }),
  to: z.string().optional().meta({ description: 'Of a new arrow: where it ends' }),
});
export type Thing = z.output<typeof thingSchema>;

/** What to do with a drawing. */
export interface Order {
  things: readonly Thing[];
  /** The ids of what is taken away. */
  remove: readonly string[];
}

export const isArrow = ({ type }: Thing): boolean => type === 'arrow';
export const isFrame = ({ type }: Thing): boolean => type === 'frame';
export const isNode = (one: Thing): boolean => !isArrow(one) && !isFrame(one);

/** Where a node leads to from now on, and how that is called. */
export function targetOf(
  { concept = '' }: Thing,
  copy: WorkingCopy,
): { id: Id; link: string; title: string } | null {
  if (!concept) return null;
  const { id, title } = requireRecord(copy, 'concepts', concept.replace(/^.*\//, ''));
  return { id, link: `/concepts/${id}`, title };
}

/** The kind of line that is called like the words of an arrow. */
export const kindOf = ({ words }: Thing, copy: WorkingCopy): Id | undefined =>
  copy.list('relationshipTypes').find(({ name }) => name === words)?.id;

export function requireEnds({ id, from, to }: Thing, isThere: (id: string) => boolean) {
  if (from && to && from !== to && isThere(from) && isThere(to)) return { from, to };
  throw new ApiError(
    'bad_request',
    `The arrow "${id}" needs two different nodes for \`from\` and \`to\``,
  );
}

const COLUMNS = 5;
const ACROSS = 80;
const DOWN = 70;

/** In rows below what is there, unless somebody has said where. What belongs into one frame stands together. */
export function inRows<T extends Thing & Pick<Box, 'width' | 'height'>>(
  nodes: readonly T[],
  present: readonly Box[],
): (T & Box)[] {
  let top =
    present.length > 0 ? Math.max(...present.map((box) => box.y + box.height)) + 2 * DOWN : 0;
  const placed = new Map<T, T & Box>();
  const free = nodes.filter(({ x, y }) => x === undefined || y === undefined);
  for (const group of Map.groupBy(free, ({ inside }) => inside).values()) {
    for (let at = 0; at < group.length; at += COLUMNS) {
      const row = group.slice(at, at + COLUMNS);
      let left = 0;
      for (const node of row) {
        placed.set(node, { ...node, x: left, y: top });
        left += node.width + ACROSS;
      }
      top += Math.max(...row.map(({ height }) => height)) + DOWN;
    }
    // The name of a frame, and room around it.
    top += DOWN;
  }
  return nodes.map((node) => placed.get(node) ?? { ...node, x: node.x!, y: node.y! });
}

/** Where a new frame is: where somebody wants it, or around what is in it. */
export function boxOfFrame({ id, x, y, width, height }: Thing, inside: readonly Box[]): Box {
  if (x !== undefined && y !== undefined && width && height) return { x, y, width, height };
  if (inside.length > 0) return frameAround(inside);
  throw new ApiError(
    'bad_request',
    `The frame "${id}" needs x, y, width and height, or nodes that are \`inside\``,
  );
}
