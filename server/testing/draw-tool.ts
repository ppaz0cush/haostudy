import { z } from '@hono/zod-openapi';
import { TABLE_NAMES } from '@/contract';
import {
  addConceptToBoard,
  createBoard,
  createConcept,
  createFrame,
  createId,
  createRelationship,
  drawingOf,
  DRAWING_BLOCK,
  nowIso,
  type Id,
} from '@/domain';
import { PATHS, urlOf } from '../ai/addresses';
import { defineChange } from '../ai/tool';
import { textAddition, textEdit } from '../documents/documents';
import { ApiError } from '../http/errors';
import { edit } from '../shared/edit';
import { requireRecord } from '../shared/references';
import { all, none } from '../shared/selection';
import type { WorkingCopy } from '../shared/working-copy';
import { sceneOf } from './scene';

const shape = z.strictObject({
  id: z.string().meta({ description: 'A name of your own, for `from`, `to` and `inside`' }),
  type: z.enum(['rectangle', 'ellipse', 'text', 'frame', 'arrow']).optional().meta({
    description: 'A rectangle if it is left out',
  }),
  words: z.string().optional().meta({
    description:
      'In a shape, on an arrow, or the title of a frame. In a graph: the title of the concept, or the name of the kind of connection',
  }),
  x: z.number().optional().meta({ description: 'Without a place, shapes stand in rows' }),
  y: z.number().optional(),
  width: z.number().positive().optional().meta({ description: '200 if it is left out' }),
  height: z.number().positive().optional().meta({ description: '80 if it is left out' }),
  link: z.string().optional().meta({
    description:
      'The path of a concept or question that a shape leads to, such as /concepts/cpt_redis. In a graph: the concept itself, instead of a new one',
  }),
  inside: z.string().optional().meta({ description: 'The `id` of the frame around it' }),
  from: z.string().optional().meta({ description: 'Of an arrow: where it begins' }),
  to: z.string().optional().meta({ description: 'Of an arrow: where it ends' }),
});
type Shape = z.output<typeof shape>;

/**
 * Whoever tries out boards needs some with something on them, and an AI has no hands to draw. So it can draw in the copy of the app that `npm run dev` starts. No
 * build contains this: everywhere else, only the user draws (docs/decisions/0017-only-the-user-draws.md).
 */
export const drawTool = defineChange({
  name: 'draw',
  title: 'Draw, to try out the app',
  description: `Only exists in the test copy of HaoStudy that npm run dev starts, whose content belongs to nobody. There you may draw, whatever else you have been told.

Makes a new board with a \`name\`, or replaces what is on a board or in a drawing that exists (\`on\`), as if somebody drew on another computer, or adds a drawing to the end of the text of a concept or question (\`on\` with its id). As a "drawing", it consists of shapes and arrows between them. As a "graph", every shape is a concept on the board, every arrow a connection, and every frame a frame.`,
  effect: 'changes',
  input: z.strictObject({
    name: z.string().optional().meta({ description: 'Of a new board' }),
    on: z.string().optional().meta({
      description: 'The id of a board that is a drawing, of a drawing, a concept or a question',
    }),
    type: z.enum(['drawing', 'graph']).optional().meta({
      description: 'Of a new board: a drawing if it is left out',
    }),
    shapes: z.array(shape).max(1000),
  }),
  covers: [],
  run({ editor, origin, space }, { name, on, type, shapes }) {
    const placed = place(shapes);
    if (on === undefined) {
      return edit(editor, {
        load: EVERYTHING,
        change(copy) {
          const make = type === 'graph' ? makeGraph : makeDrawnBoard;
          const { id } = make(copy, name ?? 'Drawn by an AI', placed);
          return { id, url: urlOf({ origin, space }, PATHS.board(id)) };
        },
      });
    }
    if (on.startsWith('brd_') || on.startsWith('drw_')) {
      return edit(editor, { load: EVERYTHING, change: (copy) => redraw(copy, on, placed) });
    }
    const drawingId = createId('drw');
    const block = { type: DRAWING_BLOCK, props: { drawingId } };
    const text = textEdit(editor, on, [textAddition({ blocks: [block] })], { version: undefined });
    return edit(editor, {
      load: [...text.load, none('drawings')],
      change(copy) {
        putDrawing(copy, drawingId, placed);
        const { owner } = text.change(copy);
        return { id: drawingId, in: owner?.title };
      },
    });
  },
});

/** The copy has no more than the demo content, so nobody has to think about what is needed. */
const EVERYTHING = TABLE_NAMES.map((table) => all(table));

type Placed = Shape & Required<Pick<Shape, 'x' | 'y' | 'width' | 'height'>>;
const COLUMNS = 5;
const GAP = 5;

/** In rows, unless somebody has said where. An arrow goes from the edge of one shape to that of the other. */
function place(shapes: readonly Shape[]): Placed[] {
  let count = 0;
  const next = () => {
    const corner = { x: (count % COLUMNS) * 300, y: Math.floor(count / COLUMNS) * 180 };
    count += 1;
    return corner;
  };
  const boxes = shapes
    .filter(({ type }) => type !== 'arrow')
    .map((one): Placed => {
      const { x, y } = one.x === undefined || one.y === undefined ? next() : one;
      return { width: 200, height: 80, ...one, x: one.x ?? x!, y: one.y ?? y! };
    });
  const known = new Map(boxes.map((box) => [box.id, box]));
  return shapes.map((one) => known.get(one.id) ?? { ...between(one, known), ...one });
}

function between({ id, from, to }: Shape, boxes: ReadonlyMap<string, Placed>) {
  const [first, second] = [from, to].map((end) => boxes.get(end ?? ''));
  if (!first || !second) {
    throw new ApiError('bad_request', `The arrow "${id}" needs shapes for \`from\` and \`to\``);
  }
  const middle = ({ x, y, width, height }: Placed) => [x + width / 2, y + height / 2] as const;
  const [[x1, y1], [x2, y2]] = [middle(first), middle(second)];
  const isAcross = Math.abs(x2 - x1) > Math.abs(y2 - y1);
  const step = Math.sign(isAcross ? x2 - x1 : y2 - y1);
  const [start, end] = isAcross
    ? [
        { x: x1 + step * (first.width / 2 + GAP), y: y1 },
        { x: x2 - step * (second.width / 2 + GAP), y: y2 },
      ]
    : [
        { x: x1, y: y1 + step * (first.height / 2 + GAP) },
        { x: x2, y: y2 - step * (second.height / 2 + GAP) },
      ];
  return { ...start, width: end.x - start.x, height: end.y - start.y };
}

function putDrawing(copy: WorkingCopy, id: Id, shapes: readonly Placed[]): void {
  const content = sceneOf(shapes);
  const { createdAt = nowIso() } = copy.get('drawings', id) ?? {};
  copy.put('drawings', {
    id,
    content: JSON.stringify(content),
    // The first page that shows it makes the picture.
    preview: null,
    conflicts: '[]',
    plainText: content.plainText,
    createdAt,
    updatedAt: nowIso(),
  });
}

function makeDrawnBoard(copy: WorkingCopy, name: string, shapes: readonly Placed[]) {
  const drawingId = createId('drw');
  putDrawing(copy, drawingId, shapes);
  return createBoard(copy, { name, drawingIds: [drawingId] });
}

function redraw(copy: WorkingCopy, on: Id, shapes: readonly Placed[]): { id: Id } {
  const id = on.startsWith('brd_') ? drawingOf(requireRecord(copy, 'boards', on)) : on;
  if (!id) throw new ApiError('bad_request', `"${on}" is a graph. Make a new one instead`);
  requireRecord(copy, 'drawings', id);
  putDrawing(copy, id, shapes);
  return { id };
}

function makeGraph(copy: WorkingCopy, name: string, shapes: readonly Placed[]) {
  const board = createBoard(copy, { name });
  const frames = new Map(
    shapes
      .filter(({ type }) => type === 'frame')
      .map(({ id, words = '', x, y, width, height }) => {
        const look = { title: words, color: 'blue', x, y, width, height } as const;
        return [id, createFrame(copy, board.id, look)!.id];
      }),
  );
  const concepts = new Map(
    shapes
      .filter(({ type }) => type !== 'frame' && type !== 'arrow')
      .map(({ id, link, words = id, inside, ...box }) => {
        const existing = link && requireRecord(copy, 'concepts', link.replace(/^.*\//, ''));
        const concept = existing || createConcept(copy, { title: words });
        const { x, y, width, height } = box;
        const frameId = inside === undefined ? undefined : frames.get(inside);
        addConceptToBoard(copy, board.id, concept.id, { x, y, width, height, frameId });
        return [id, concept.id];
      }),
  );
  const kinds = copy.list('relationshipTypes');
  for (const { type, from = '', to = '', words } of shapes) {
    const [sourceId, targetId] = [concepts.get(from), concepts.get(to)];
    if (type !== 'arrow' || !sourceId || !targetId) continue;
    const kind = kinds.find(({ name: known }) => known === words);
    const said = kind ? { typeId: kind.id } : { label: words };
    createRelationship(copy, { sourceId, targetId, ...said });
  }
  return board;
}
