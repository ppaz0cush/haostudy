import { z } from '@hono/zod-openapi';
import { dates, named, pageOf, versionField } from '../http/schemas';

export const drawingSchema = named(
  'Drawing',
  z
    .object({
      id: z.string(),
      version: versionField,
      text: z.string().meta({ description: 'All text in the drawing' }),
      shownIn: z
        .object({
          type: z.enum(['concept', 'question', 'attempt', 'template']),
          id: z.string(),
          title: z.string(),
        })
        .nullable()
        .meta({ description: 'Whose document shows it. Null: none does at the moment' }),
      picture: z
        .object({ fileId: z.string(), width: z.number(), height: z.number() })
        .nullable()
        .meta({
          description: 'An SVG of it, see GET /files/{id}/content. Null until the app has made one',
        }),
      otherVersions: z.int().meta({
        description:
          'How many other versions wait for the user to decide, because it was drawn on two computers at the same time',
      }),
      ...dates,
    })
    .meta({
      description:
        'A drawing in a document. Only the app can create and change drawings; a program can read them, and move them within a document together with their block',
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
