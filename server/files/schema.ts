import { z } from '@hono/zod-openapi';
import { named, pageOf } from '../http/schemas';
import type { Complete, Found } from '../shared/selection';

export const fileSchema = named(
  'File',
  z
    .object({
      id: z.string(),
      name: z.string(),
      mimeType: z.string(),
      size: z.int().meta({ description: 'In bytes' }),
      sha256: z.string().meta({ description: 'The checksum of the content' }),
      createdAt: z.iso.datetime(),
    })
    .meta({
      description:
        'An image or another file. Documents show it with the address "attachment:<id>", in Markdown as ![Name](attachment:<id>). It never changes: upload another one instead',
    }),
  {
    id: 'att_01',
    name: 'cache-aside.png',
    mimeType: 'image/png',
    size: 48213,
    sha256: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
    createdAt: '2026-12-01T09:30:00.000Z',
  },
);
export type FileAnswer = z.output<typeof fileSchema>;
export const filePageSchema = pageOf(fileSchema);

export const uploadQuery = z.strictObject({
  name: z.string().trim().min(1).max(255).meta({
    description: 'What the user sees, with its ending',
    example: 'cache-aside.png',
  }),
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/, 'has to be 64 hexadecimal digits in small letters')
    .optional()
    .meta({
      description: 'The checksum of the content (`sha256sum`). Only needed for more than 4 MB',
    }),
});

export const toFile = ({ value }: Found<'attachments'>): FileAnswer => {
  const { id, name, mimeType, size, sha256, createdAt } = value;
  return { id, name, mimeType, size, sha256, createdAt } satisfies Complete<'attachments'>;
};
