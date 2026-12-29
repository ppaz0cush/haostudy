import { z } from '@hono/zod-openapi';
import { idList, dates, named, pageOf, versionField } from '../http/schemas';
import { COLORS, KINDS, type Color, type Kind } from './excalidraw/elements';

const shownIn = z
  .object({
    type: z.enum(['concept', 'question', 'attempt', 'template', 'board']),
    id: z.string(),
    title: z.string(),
  })
  .nullable();

export const drawingSchema = named(
  'Drawing',
  z
    .object({
      id: z.string(),
      version: versionField,
      text: z.string().meta({ description: 'All text in the drawing' }),
      shownIn: shownIn.meta({
        description:
          'Whose document shows it, or the board that it is. Null: nothing shows it at the moment',
      }),
      picture: z
        .object({ fileId: z.string(), width: z.number(), height: z.number() })
        .nullable()
        .meta({
          description:
            'An SVG of it, see GET /files/{id}/content. Null after a program has changed the drawing, until the app has made a new one',
        }),
      otherVersions: z.int().meta({
        description:
          'How many other versions wait for the user to decide, because it was drawn on two computers at the same time',
      }),
      ...dates,
    })
    .meta({
      description:
        'A drawing in a document, or one that is a board. It is part of that only. In a document it can be moved together with its block',
    }),
  {
    id: 'drw_01',
    version: '412-3f9a1c07',
    text: 'Client\nCache\nDatabase',
    shownIn: { type: 'concept', id: 'cpt_cache_aside', title: 'Cache-aside' },
    picture: { fileId: 'att_01', width: 640, height: 320 },
    otherVersions: 0,
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type DrawingAnswer = z.output<typeof drawingSchema>;
export const drawingPageSchema = pageOf(drawingSchema);

export const sceneSchema = named(
  'DrawingContent',
  z.object({
    format: z.string().meta({ description: 'The program that understands the scene' }),
    formatVersion: z.number(),
    scene: z.any().meta({ description: 'What that program stores, unchanged' }),
    files: z.record(z.string(), z.string()).meta({
      description: 'The id of the file behind each image in the scene',
    }),
    plainText: z.string(),
  }),
  {
    format: 'excalidraw',
    formatVersion: 1,
    scene: { elements: [{ type: 'text', text: 'Cache', x: 0, y: 0 }] },
    files: {},
    plainText: 'Cache',
  },
);

const kinds = Object.keys(KINDS) as [Kind, ...Kind[]];
const colors = Object.keys(COLORS) as [Color, ...Color[]];

/** What one request can write within the few milliseconds that it has. */
const MOST_ELEMENTS = 100;

const words = z.string().max(2000).optional().meta({
  description:
    'In a shape or on an arrow, only a few. A text consists of them, and of a frame they are the name. "" takes them away',
});
const end = z.string().optional();
const place = z.number().min(-100_000).max(100_000).optional();
const size = z.number().max(100_000).optional();

const elementInput = z.strictObject({
  id: z.string().min(1).max(100).meta({
    description: 'Choose a short one, such as "broker". An existing one changes that element',
  }),
  kind: z.enum(kinds).optional().meta({
    description:
      'Needed for a new one. text: words without a shape. line: an arrow without a head. frame: a box with a name around others',
  }),
  words,
  from: end.meta({ description: 'arrow, line: the id of the element where it starts' }),
  to: end.meta({ description: 'arrow, line: the id of the element where it ends' }),
  inside: z.string().optional().meta({
    description: 'The id of the frame around it. "" takes it out. Arrows need none',
  }),
  linkTo: z.string().optional().meta({
    description:
      'Only on a board: the id of the concept or question that opens when the user clicks the element. "" takes the link away',
  }),
  color: z.enum(colors).optional().meta({
    description: 'Of the line, with a pale filling',
  }),
  x: place.meta({
    description: 'The left edge. Without x and y, a good place is found',
  }),
  y: place.meta({ description: 'The upper edge. It grows downwards' }),
  width: size.meta({
    description:
      'Without width and height, it fits its words. Of an arrow that connects nothing, they are the way from x and y to its end',
  }),
  height: size,
});
export type ElementInput = z.output<typeof elementInput>;

export const drawnElementSchema = named(
  'DrawingElement',
  z.object({
    ...elementInput.shape,
    kind: z.enum([...kinds, 'freehand', 'image', 'other']).meta({
      description:
        'freehand, image and other were not made of the kinds that you can write. You can move or remove them',
    }),
    more: z.array(z.string()).optional().meta({
      description:
        'What this form has no field for, such as other colors, dashed lines, or a group. It stays as it is when you change something',
    }),
  }),
  { id: 'get', kind: 'arrow', words: '1. get', from: 'client', to: 'cache' },
);
export type DrawnElement = z.output<typeof drawnElementSchema>;

export const elementsSchema = named(
  'DrawingElements',
  z.object({
    id: z.string(),
    version: versionField,
    elements: z.array(drawnElementSchema).meta({
      description:
        'Those further back come before those that cover them. An arrow has no place of its own when it connects two elements',
    }),
  }),
  {
    id: 'drw_01',
    version: '412-3f9a1c07',
    elements: [
      { id: 'client', kind: 'box', words: 'Client', x: 0, y: 0, width: 120, height: 60 },
      { id: 'cache', kind: 'box', words: 'Cache', color: 'blue', x: 0, y: 138, width: 120, height: 60 }, // prettier-ignore
      { id: 'get', kind: 'arrow', words: '1. get', from: 'client', to: 'cache' },
    ],
  },
);
export type ElementsAnswer = z.output<typeof elementsSchema>;

const direction = z.enum(['down', 'right']).optional().meta({
  description:
    'Where the arrows lead when places are found. Without it: down, or right when there are frames, because arrows from above would cross their names',
});
const elements = z.array(elementInput).max(MOST_ELEMENTS);

export const newDrawingSchema = named(
  'NewDrawing',
  z.strictObject({
    into: z.string().meta({
      description: 'The text that shows it: the id of a concept, question or template, or of the document itself', // prettier-ignore
    }),
    after: z.string().nullable().optional().meta({
      description:
        'The id of the block after which it stands, see GET /documents/{id}?format=parts. Null: at the beginning. Without it: at the end',
    }),
    caption: z.string().max(500).optional().meta({ description: 'Stands below the drawing' }),
    elements: elements.min(1),
    direction,
  }),
  {
    into: 'cpt_cache_aside',
    caption: 'A read with a cache',
    elements: [
      { id: 'client', kind: 'box', words: 'Client' },
      { id: 'cache', kind: 'box', words: 'Cache', color: 'blue' },
      { id: 'get', kind: 'arrow', words: '1. get', from: 'client', to: 'cache' },
    ],
  },
);
export type NewDrawing = z.output<typeof newDrawingSchema>;

export const drawingChangeSchema = named(
  'DrawingChange',
  z.strictObject({
    elements: elements.optional().meta({
      description:
        'New elements, and existing ones with only the fields that change. Everything else stays exactly as it is',
    }),
    removeIds: idList.optional().meta({
      description:
        'Elements to remove, and the arrows that connect them, unless they connect something else now. What is in a frame stays',
    }),
    arrange: z.boolean().optional().meta({
      description:
        'true: find a new place for everything. Only when the user wants it, because it moves what he has placed',
    }),
    direction,
  }),
  { elements: [{ id: 'cache', words: 'Redis', color: 'red' }] },
);
export type DrawingChange = z.output<typeof drawingChangeSchema>;
/** What both of them do with the elements. */
export type SceneChange = DrawingChange;

export const drawingAddedSchema = named(
  'DrawingAdded',
  z.object({
    ...elementsSchema.shape,
    documentId: z.string(),
    documentVersion: versionField.meta({
      description: 'Of the text that shows it, which has changed too',
    }),
    shownIn: shownIn.meta({ description: 'Whose text it is' }),
  }),
  {
    id: 'drw_01',
    version: '412-3f9a1c07',
    elements: [{ id: 'client', kind: 'box', words: 'Client', x: 0, y: 0, width: 120, height: 60 }],
    documentId: 'doc_cpt_cache_aside',
    documentVersion: '412-3f9a1c07',
    shownIn: { type: 'concept', id: 'cpt_cache_aside', title: 'Cache-aside' },
  },
);
export type DrawingAdded = z.output<typeof drawingAddedSchema>;
