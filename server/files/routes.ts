import { createRoute, z } from '@hono/zod-openapi';
import { creationHeaders, editorOf } from '../http/changes';
import { ApiError } from '../http/errors';
import { answers, createRouter } from '../http/router';
import { idParam, pageQuery } from '../http/schemas';
import { addFile, getFile, listFiles, receiveContent } from './attachments';
import { sendCurrentFile, sendFile, storeFile } from './files';
import { filePageSchema, fileSchema, uploadQuery } from './schema';

const tags = ['Files'];
const binary = z.any().meta({ type: 'string', format: 'binary' });
const params = idParam('file', 'att_01');
const content = {
  200: {
    description: 'The content',
    content: { 'application/octet-stream': { schema: binary } },
  },
};

export const fileRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/files',
      tags,
      summary: 'List files',
      description: 'Images and other files that were added to documents, without their content',
      request: { query: z.strictObject(pageQuery) },
      responses: answers(filePageSchema, 'One page of files, the newest first'),
    }),
    async (c) => c.json(await listFiles(c.env.DB, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/files',
      tags,
      summary: 'Upload a file',
      description:
        'The body is the content itself, not a form, with its type as Content-Type: `curl --data-binary @cache.png -H "Content-Type: image/png" ".../files?name=cache.png"`. It has 50 MB at most. Nothing shows the file until a document does: add a block with the Markdown ![Name](attachment:<id>)',
      request: {
        query: uploadQuery,
        headers: creationHeaders,
        body: { required: true, content: { '*/*': { schema: binary } } },
      },
      responses: answers(fileSchema, 'The new file'),
    }),
    async (c) => {
      const { name, sha256 } = c.req.valid('query');
      const mimeType = c.req.header('Content-Type')?.split(';')[0]?.trim();
      if (!mimeType || mimeType === 'application/x-www-form-urlencoded') {
        throw new ApiError(
          'bad_request',
          'header.Content-Type: has to be the type of the file, such as image/png',
        );
      }
      const stored = await receiveContent(c.env, c.req.raw, sha256);
      const file = { name, mimeType, ...stored };
      return c.json(await addFile(await editorOf(c, file), file), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/files/{id}',
      tags,
      summary: 'Read what is known about a file',
      description: 'Its name, type and size. The content has an address of its own',
      request: { params },
      responses: answers(fileSchema, 'The file'),
    }),
    async (c) => c.json(await getFile(c.env.DB, c.req.valid('param').id), 200),
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/files/{id}/content',
      tags,
      summary: 'Download a file',
      description: 'The content as it was uploaded, for example an image',
      request: { params },
      responses: content,
    }),
    async (c) => sendCurrentFile(c.env, c.req.valid('param').id, c.req.raw),
  )
  .openapi(
    createRoute({
      method: 'put',
      path: '/files/{sha256}',
      tags: ['Synchronization'],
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
      tags: ['Synchronization'],
      summary: 'The content of an attachment, such as an image in a document',
      request: { params: z.object({ id: z.string(), attachmentId: z.string() }) },
      responses: content,
    }),
    async (c) => {
      const { id, attachmentId } = c.req.valid('param');
      return sendFile(c.env, id, attachmentId, c.req.raw);
    },
  );
