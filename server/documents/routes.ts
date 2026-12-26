import { createRoute, z } from '@hono/zod-openapi';
import { changeHeaders, editorOf, withVersion } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { addText, removeBlock, replaceBlock, replaceText } from './documents';
import { readDocument } from './read';
import {
  additionSchema,
  documentChangeSchema,
  documentSchema,
  formatField,
  replacementSchema,
} from './schema';

const tags = ['Documents'];

const params = z.object({
  id: z.string().meta({
    description:
      'The id of the concept or template whose text it is, of the question whose answer it is, of an attempt, or of the document itself (`documentId`, `answerDocumentId`)',
    example: 'cpt_cache_aside',
  }),
});
const blockParams = params.extend({
  blockId: z.string().meta({
    description: 'The id of a block, from format=parts or format=blocks',
    example: 'b7',
  }),
});

export const documentRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/documents/{id}',
      tags,
      summary: 'Read a text',
      description:
        'The text of a concept or template, the answer to a question, or an attempt, which can only be read. Without a format you get Markdown, which is best for reading. Before changing something, read format=parts',
      request: { params, query: z.strictObject({ format: formatField }) },
      responses: answers(documentSchema, 'The text'),
    }),
    async (c) => {
      const { format } = c.req.valid('query');
      return c.json(
        withVersion(c, await readDocument(c.env.DB, c.req.valid('param').id, format)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'put',
      path: '/documents/{id}',
      tags,
      summary: 'Replace a whole text',
      description:
        'Writes the first text, or replaces everything. If there is text already, If-Match has to say which version you have read. With `markdown`, paragraphs that are still the same stay as they are; the request is refused with "loses_formatting" when others have something that Markdown cannot express. To correct one paragraph, replace only its block',
      request: { params, headers: changeHeaders, body: body(replacementSchema) },
      responses: answers(documentChangeSchema, 'What was written, and what was there before'),
    }),
    async (c) => {
      const content = c.req.valid('json');
      const editor = await editorOf(c, content);
      return c.json(
        withVersion(c, await replaceText(editor, c.req.valid('param').id, content)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/documents/{id}/blocks',
      tags,
      summary: 'Add to a text',
      description:
        'At the end, at the beginning, or after a block. Everything that is there stays as it is. If there is no text yet, this creates it',
      request: { params, headers: changeHeaders, body: body(additionSchema) },
      responses: answers(documentChangeSchema, 'What was added, with the ids of the blocks'),
    }),
    async (c) => {
      const content = c.req.valid('json');
      const editor = await editorOf(c, content);
      return c.json(withVersion(c, await addText(editor, c.req.valid('param').id, content)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'put',
      path: '/documents/{id}/blocks/{blockId}',
      tags,
      summary: 'Replace one block',
      description:
        'The way to correct a paragraph. One or more blocks take its place, and the first of them keeps its id. Blocks that are nested below it stay, unless you send others',
      request: { params: blockParams, headers: changeHeaders, body: body(replacementSchema) },
      responses: answers(documentChangeSchema, 'What was written, and what was there before'),
    }),
    async (c) => {
      const content = c.req.valid('json');
      const { id, blockId } = c.req.valid('param');
      const editor = await editorOf(c, content);
      return c.json(withVersion(c, await replaceBlock(editor, id, blockId, content)), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/documents/{id}/blocks/{blockId}',
      tags,
      summary: 'Delete one block',
      description: 'Together with what is nested below it. The answer contains all of it',
      request: { params: blockParams, headers: changeHeaders },
      responses: answers(documentChangeSchema, 'What was there before'),
    }),
    async (c) => {
      const { id, blockId } = c.req.valid('param');
      return c.json(withVersion(c, await removeBlock(await editorOf(c), id, blockId)), 200);
    },
  );
