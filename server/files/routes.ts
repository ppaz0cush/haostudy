import { createRoute, z } from '@hono/zod-openapi';
import { answers, createRouter } from '../http/router';
import { sendFile, storeFile } from './files';

const tags = ['Files'];
const binary = z.any().meta({ type: 'string', format: 'binary' });

export const fileRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'put',
      path: '/files/{sha256}',
      tags,
      summary: 'Stores the content of a file. An attachment can refer to it afterwards',
      request: {
        params: z.object({
          sha256: z
            .string()
            .regex(/^[0-9a-f]{64}$/)
            .meta({ description: 'The checksum of the content, which is its name' }),
        }),
        body: { content: { 'application/octet-stream': { schema: binary } } },
      },
      responses: answers(z.object({ done: z.literal(true) }), 'Stored, or it was there already'),
    }),
    async (c) => {
      await storeFile(c.env, c.req.valid('param').sha256, c.req.raw);
      return c.json({ done: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/workspaces/{id}/attachments/{attachmentId}/content',
      tags,
      summary: 'The content of an attachment, such as an image in a document',
      request: { params: z.object({ id: z.string(), attachmentId: z.string() }) },
      responses: {
        200: {
          description: 'The file',
          content: { 'application/octet-stream': { schema: binary } },
        },
      },
    }),
    async (c) => {
      const { id, attachmentId } = c.req.valid('param');
      return sendFile(c.env, id, attachmentId, c.req.raw);
    },
  );
