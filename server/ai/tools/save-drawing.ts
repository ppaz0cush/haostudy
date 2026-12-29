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
import { PATHS } from '../addresses';
import { defineChange } from '../tool';
import { saveOne, which } from './saving';

const { into, caption, elements } = newDrawingSchema.shape;

type SavedDrawing = Omit<ElementsAnswer, 'version'> &
  Partial<DrawingAdded> & { version: string | undefined };

/** Without them, an AI tells the user that he sees an old picture, and leaves a caption that is wrong now. */
const PICTURE = 'The user sees it as it is now: the app makes a new picture by itself.';
const CAPTION = 'Its caption is as before. If that is wrong now, change it with edit_text.';

export const saveDrawingTool = defineChange({
  name: 'save_drawing',
  title: 'Save a drawing',
  description: `Draws in a text, or on a board that is a drawing (save_board with \`type\`): shapes and words, connected by arrows. It also changes a drawing, one of the user too. Use it where a picture explains more than words: how parts work together, what happens in which order, how something is built. For how concepts belong together, a board is better (create_graph, save_board), and for comparing things a table in the text.

Without \`id\` it is a new drawing, which needs \`into\` and \`elements\`. With \`id\`, send only the elements that change, by their ids, and new ones. Everything else stays exactly as the user has drawn it. Read the drawing with fetch first, and send its \`version\` along. For what is on a board, \`id\` is its \`drawingId\`; there, \`linkTo\` lets a shape open a concept or question.

Leave out places and sizes: the server knows how large words are, and arranges everything. Give them only when a place means something, as on a time axis, and then to all shapes.

So that it is easy to read:
- One idea, 4 to 15 shapes. Rather two drawings than a crowded one.
- One to five words in a shape. The rest belongs into the text or the caption.
- Words on an arrow say what happens, such as "2. commits offset". Number them when the order matters.
- Frames around what belongs together, as a server and its parts.
- One or two colors that mean something, the rest black.
- The user's language, and the names that his text uses.`,
  effect: 'changes',
  input: z.strictObject({
    ...which,
    into: into.optional().meta({
      description:
        'For a new one: the text that shows it, by the id of the concept, question or template',
    }),
    after: z.string().optional().meta({
      description:
        'For a new one: the id of the block after which it stands, from read_text. Without it: at the end',
    }),
    caption: caption.meta({
      description: 'For a new one: one sentence below it. To change it later, use edit_text',
    }),
    ...drawingChangeSchema.shape,
    elements: elements.optional().meta({
      description: 'New ones, and existing ones with only what changes',
    }),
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
            (type === 'concept' || type === 'question' || type === 'board') && {
              url: origin + PATHS[type](id),
            }),
          note: drawing.id ? `${PICTURE} ${CAPTION}` : PICTURE,
        };
      },
    });
  },
});
