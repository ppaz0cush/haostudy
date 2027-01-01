import { z } from '@hono/zod-openapi';
import { dates, named, pageOf, versionField } from '../http/schemas';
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
            'An SVG of it, see GET /files/{id}/content. Null after an earlier version was put back, until the app has made a new one',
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

const drawnElementSchema = named(
  'DrawingElement',
  z.object({
    id: z.string(),
    kind: z.enum([...kinds, 'freehand', 'image', 'other', 'branch', 'node']).meta({
      description:
        'text: words without a shape. line: an arrow without a head. frame: a box with a name around others. freehand: drawn with a pen, and only its place is known. branch: of a mindmap. node: of a knowledge graph. Lines between its concepts are no elements of it, see GET /graph',
    }),
    words: z.string().optional().meta({
      description:
        'In a shape or on an arrow. A text consists of them, and of a frame they are the name',
    }),
    note: z.string().optional().meta({ description: 'What the user has noted on it, as Markdown' }),
    from: z.string().optional().meta({
      description: 'arrow, line: the id of the element where it starts',
    }),
    to: z.string().optional().meta({
      description: 'arrow, line: the id of the element where it ends',
    }),
    inside: z.string().optional().meta({ description: 'The id of the frame around it' }),
    parent: z.string().optional().meta({
      description: 'Of a mindmap: the id of the branch above it',
    }),
    linkTo: z.string().optional().meta({
      description: 'The id of the concept whose page the element opens',
    }),
    color: z.enum(colors).optional().meta({
      description: 'Of the filling, or of the line when there is none. Black if it is missing',
    }),
    x: z.number().optional().meta({ description: 'The left edge' }),
    y: z.number().optional().meta({ description: 'The upper edge. It grows downwards' }),
    width: z.number().optional().meta({
      description:
        'Of an arrow with a loose end, width and height are the way from x and y to its end',
    }),
    height: z.number().optional(),
    more: z.array(z.string()).optional().meta({
      description:
        'What this form has no field for, such as other colors, dashed lines, or a group',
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
