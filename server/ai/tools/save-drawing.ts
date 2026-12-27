import { z } from '@hono/zod-openapi';
import { drawingChange, newDrawing } from '../../drawings/change';
import {
  drawingChangeSchema,
  newDrawingSchema,
  type DrawingAdded,
  type ElementsAnswer,
} from '../../drawings/schema';
import { edit } from '../../shared/edit';
import { placed, type Step } from '../../shared/steps';
import { addressOf } from '../addresses';
import { defineChange } from '../tool';
import { saveOne, which } from './saving';

const { into, caption, elements } = newDrawingSchema.shape;

type SavedDrawing = ElementsAnswer & Partial<DrawingAdded>;

export const saveDrawingTool = defineChange({
  name: 'save_drawing',
  title: 'Save a drawing',
  description: `Draws something in a text: boxes, ellipses, diamonds, words and frames, connected by arrows. It also changes a drawing, one of the user too. A drawing helps where a picture explains more than words: how parts work together, what happens in which order, how something is built. For how concepts belong together, a board is better (create_graph, save_board), and for comparing things a table in the text.

Without \`id\` it is a new drawing, which needs \`into\` and \`elements\`. With \`id\`, send only the elements that change, by their ids, and new ones; \`removeIds\` takes elements away. Everything else stays exactly as the user has drawn it. Read the drawing first to know its elements.

Leave out places and sizes. The server knows how large words are and arranges everything by how the arrows lead, and it cannot go wrong. Give x, y, width and height only when the place itself means something, such as a time axis, and then to all of them.

So that it is easy to read:
- One idea in each drawing, with about 4 to 15 shapes. Rather two drawings than a crowded one.
- One to five words in a shape. Everything longer belongs into the text or the caption.
- Words on an arrow say what happens, such as "2. commits offset". Number the steps when their order matters.
- Use a frame for what belongs together, such as one server with its parts. Frames cannot be in each other.
- One or two colors that mean something, and the rest black.
- The user's language, and the names that his text uses.

The app makes the picture itself. The user can go on drawing in it, and can take everything back.`,
  effect: 'changes',
  input: z.strictObject({
    ...which,
    into: into.optional().meta({
      description: 'For a new one: the text that shows it, by the id of the concept or question',
    }),
    after: z.string().optional().meta({
      description:
        'For a new one: the id of the block after which it stands, from read_text with format "parts". Without it: at the end',
    }),
    caption: caption.meta({
      description: 'For a new one: one sentence below it. To change it later, use edit_text',
    }),
    ...drawingChangeSchema.shape,
    elements: elements.optional(),
  }),
  covers: ['POST /drawings', 'PATCH /drawings/{id}'],
  run({ editor, origin }, drawing) {
    const { load, change }: Step<SavedDrawing> = placed('', () =>
      saveOne(
        drawing,
        { fields: newDrawingSchema, step: (draft) => newDrawing(editor, draft) },
        { fields: drawingChangeSchema, step: drawingChange },
      ),
    );
    return edit(editor, {
      load,
      change: (copy) => {
        const { elements: all, ...answer } = change(copy);
        const { type, id } = answer.shownIn ?? {};
        return {
          ...answer,
          elements: all.length,
          ...(id &&
            (type === 'concept' || type === 'question') && { url: addressOf(origin, type, id) }),
        };
      },
    });
  },
});
