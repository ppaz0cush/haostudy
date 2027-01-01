import { z } from '@hono/zod-openapi';
import { TABLE_NAMES } from '@/contract';
import {
  beginMindmap,
  createId,
  DRAWING_BLOCK,
  EMPTY_DRAWING,
  EMPTY_GRAPH,
  GRAPH_FORMAT,
  MINDMAP_FORMAT,
  nowIso,
  readElements,
  readGraph,
  readMindmap,
  wordsOnGraph,
  wordsOnMindmap,
  wordsOnScene,
  type DrawingContent,
  type Id,
  type JsonValue,
} from '@/domain';
import { PATHS, urlOf } from '../../ai/addresses';
import { defineChange } from '../../ai/tool';
import { textAddition, textEdit } from '../../documents/documents';
import { describeContent } from '../../drawings/describe';
import { edit } from '../../shared/edit';
import { requireRecord } from '../../shared/references';
import { all } from '../../shared/selection';
import type { WorkingCopy } from '../../shared/working-copy';
import { drawInExcalidraw } from './excalidraw';
import { drawOnGraph } from './graph';
import { drawOnMindmap } from './mindmap';
import { thingSchema, type Order } from './things';

type Draw = (scene: JsonValue, order: Order, copy: WorkingCopy) => JsonValue;

const KINDS = {
  graph: {
    begin: () => EMPTY_GRAPH,
    draw: drawOnGraph,
    wordsOn: (scene) => wordsOnGraph(readGraph(scene)),
  },
  mindmap: {
    begin: beginMindmap,
    draw: drawOnMindmap,
    wordsOn: (scene) => wordsOnMindmap(readMindmap(scene)),
  },
  excalidraw: {
    begin: () => ({ ...EMPTY_DRAWING, formatVersion: 2 }),
    draw: drawInExcalidraw,
    wordsOn: (scene) => wordsOnScene(readElements(scene)),
  },
} as const satisfies Record<
  string,
  {
    begin: (title: string) => DrawingContent;
    draw: Draw;
    wordsOn: (scene: JsonValue) => string;
  }
>;
type Kind = keyof typeof KINDS;
const KIND_OF: Readonly<Record<string, Kind>> = {
  [GRAPH_FORMAT]: 'graph',
  [MINDMAP_FORMAT]: 'mindmap',
  [EMPTY_DRAWING.format]: 'excalidraw',
};

/** The copy for development has little more than the example content, so nobody has to think about what is needed. */
const EVERYTHING = TABLE_NAMES.map((table) => all(table));

/**
 * Whoever tries out the app needs drawings with something on them, and an AI has no hands to draw. So it can draw in the copy of the app that `npm run dev` starts. No build
 * contains this: everywhere else, only the user draws (docs/decisions/0017-only-the-user-draws.md).
 */
export const drawTool = defineChange({
  name: 'draw',
  title: 'Draw, to try out the app',
  description: `Only exists in the copy of HaoStudy that npm run dev starts, whose content belongs to nobody. There you may draw, whatever else you have been told.

With \`on\` the id of a concept, it puts a new drawing at the end of its page: a knowledge graph, a mindmap (with the name of the concept in the middle) or a free drawing in Excalidraw. With the id of a drawing, it changes that one as somebody on another computer would: what you do not name stays as it is. Without \`things\` and \`remove\`, it only says what is on it, with the ids.`,
  effect: 'changes',
  input: z.strictObject({
    on: z.string().meta({ description: 'The id of a concept, or of a drawing' }),
    kind: z
      .enum(Object.keys(KINDS) as [Kind, ...Kind[]])
      .optional()
      .meta({
        description: 'Of a new drawing. A graph if it is left out',
      }),
    things: z.array(thingSchema).max(1000).optional(),
    remove: z.array(z.string()).optional().meta({
      description: 'The ids of what is taken away. In a mindmap with everything below it',
    }),
  }),
  covers: [],
  run({ editor, origin, space }, { on, kind = 'graph', things = [], remove = [] }) {
    const order = { things, remove };
    const urlOn = (conceptId: Id, id: Id) => urlOf({ origin, space }, PATHS.drawing(conceptId, id));
    if (on.startsWith('drw_')) {
      return edit(editor, {
        load: EVERYTHING,
        change(copy) {
          const before = JSON.parse(requireRecord(copy, 'drawings', on).content) as DrawingContent;
          const owner = pageOf(copy, on);
          const url = owner && urlOn(owner.id, on);
          if (things.length + remove.length === 0) {
            return { id: on, url, things: describeContent(before) };
          }
          put(copy, on, before, order);
          return { id: on, url };
        },
      });
    }
    const id = createId('drw');
    const block = { type: DRAWING_BLOCK, props: { drawingId: id } };
    // Programs must not put a drawing on a page, and only an earlier text is never asked for that.
    const added = { ...textAddition({ blocks: [block] }), isEarlier: true };
    const text = textEdit(editor, on, [added]);
    return edit(editor, {
      load: [...EVERYTHING, ...text.load],
      change(copy) {
        const { id: conceptId, title } = requireRecord(copy, 'concepts', on);
        put(copy, id, KINDS[kind].begin(title), order);
        text.change(copy);
        return { id, url: urlOn(conceptId, id) };
      },
    });
  },
});

function put(copy: WorkingCopy, id: Id, before: DrawingContent, order: Order): void {
  const { draw, wordsOn } = KINDS[KIND_OF[before.format]!];
  const scene = draw(before.scene, order, copy);
  const content: DrawingContent = { ...before, scene, plainText: wordsOn(scene) };
  const { createdAt = nowIso(), conflicts = '[]' } = copy.get('drawings', id) ?? {};
  copy.put('drawings', {
    id,
    content: JSON.stringify(content),
    // The first page that shows it makes the picture.
    preview: null,
    conflicts,
    plainText: content.plainText,
    createdAt,
    updatedAt: nowIso(),
  });
}

/** The concept whose page shows a drawing. */
function pageOf(copy: WorkingCopy, drawingId: Id) {
  const text = copy.list('documents').find(({ blocks }) => blocks.includes(`"${drawingId}"`));
  return copy.list('concepts').find(({ documentId }) => text && documentId === text.id);
}
