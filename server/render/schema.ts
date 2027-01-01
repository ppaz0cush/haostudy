import { z } from '@hono/zod-openapi';
import {
  newRenderPageSchema,
  renderPageChangeSchema,
  type RenderPage,
  type RenderPages,
} from '@/contract';
import { named } from '../http/schemas';

const example: RenderPage = {
  id: 'pag_0a1b2c3d4e5f',
  link: 'kafka-ack',
  title: 'How Kafka acknowledges',
  sha256: '3f9a1c07'.repeat(8),
  size: 48_210,
  isPublic: false,
  isArchived: false,
  createdAt: '2026-12-01T09:30:00.000Z',
  updatedAt: '2026-12-20T17:05:12.000Z',
};

export const renderPageSchema = named(
  'RenderPage',
  z.object({
    id: z.string(),
    link: z.string().meta({ description: 'What stands in its address: `<address>/<link>`' }),
    title: z.string(),
    sha256: z.string().meta({
      description:
        'The checksum of its HTML. GET /backup/files/{sha256} has the HTML, and as If-Match it says which one you have read',
    }),
    size: z.int().meta({ description: 'Of its HTML, in bytes' }),
    isPublic: z.boolean().meta({
      description:
        'Whether everybody can open it who has its link. Otherwise only the user can, from HaoStudy',
    }),
    isArchived: z.boolean().meta({ description: 'Only tidies the list' }),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  }) satisfies z.ZodType<RenderPage>,
  example,
);

export const renderPagesSchema = named(
  'RenderPages',
  z.object({
    address: z.string().meta({ description: 'Where all of them are' }),
    pages: z.array(renderPageSchema).meta({ description: 'The newest first' }),
  }) satisfies z.ZodType<RenderPages>,
  { address: 'https://render.example.workers.dev', pages: [example] },
);

const { id, link, title, sha256 } = example;
export const newPageSchema = newRenderPageSchema.meta({ example: { id, link, title, sha256 } });
export const pageChangeSchema = renderPageChangeSchema.meta({ example: { isArchived: true } });
