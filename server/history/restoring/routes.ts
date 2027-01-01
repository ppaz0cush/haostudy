import { createRoute, z } from '@hono/zod-openapi';
import { changeHeaders, creationHeaders, editorOf, withVersion } from '../../http/changes';
import { answers, body, createRouter } from '../../http/router';
import { idParam } from '../../http/schemas';
import { restoreFromTrash } from './entry';
import { restoreOwnerless } from './ownerless';
import {
  earlierValuesSchema,
  newOwnerSchema,
  restoredEntrySchema,
  restoredPageSchema,
  restoredValuesSchema,
  restoredVersionSchema,
  versionChoiceSchema,
} from './schema';
import { restoreValues } from './values';
import { restoreDrawing, restorePage } from './version';

const tags = ['Restoring'];

export const restoringRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'post',
      path: '/trash/{id}/restore',
      tags,
      summary: 'Bring back an entry of the trash',
      description:
        'An entry is what was deleted together. All of it that is still deleted comes back, with its text and everything that belonged to it, as far as that still fits. What refers to it gets these links back',
      request: {
        params: z.object({
          id: z.string().meta({
            description: 'The `step` of the entry, see `GET /workspaces/{id}/trash`',
            example: 'stp_01',
          }),
        }),
        headers: creationHeaders,
      },
      responses: answers(restoredEntrySchema, 'What is back, and what is not'),
    }),
    async (c) => c.json(await restoreFromTrash(await editorOf(c), c.req.valid('param').id), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/documents/{id}/restore',
      tags,
      summary:
        'Go back to an earlier version of a page: its text, and its drawings as they were at that time',
      description:
        'They take the place of the present ones, which become versions themselves. `GET /workspaces/{id}/records/documents/{recordId}/versions` lists all that are kept. An attempt cannot be changed',
      request: {
        params: idParam('document, or of whose text it is', 'cpt_cache_aside'),
        headers: changeHeaders,
        body: body(versionChoiceSchema),
      },
      responses: answers(restoredPageSchema, 'The page is as it was'),
    }),
    async (c) => {
      const choice = c.req.valid('json');
      const editor = await editorOf(c, choice);
      return c.json(
        withVersion(c, await restorePage(editor, c.req.valid('param').id, choice.revision)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/drawings/{id}/restore',
      tags,
      summary: 'Go back to an earlier version of a drawing',
      description:
        'As with a text: `GET /workspaces/{id}/records/drawings/{recordId}/versions` lists all that are kept. Its picture is missing until a browser has opened the page with it',
      request: {
        params: idParam('drawing', 'drw_01'),
        headers: changeHeaders,
        body: body(versionChoiceSchema),
      },
      responses: answers(restoredVersionSchema, 'The drawing is as it was'),
    }),
    async (c) => {
      const choice = c.req.valid('json');
      const editor = await editorOf(c, choice);
      return c.json(
        withVersion(c, await restoreDrawing(editor, c.req.valid('param').id, choice.revision)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/history/{id}/restore',
      tags,
      summary: 'Give fields the values that they had before a change',
      description:
        'Of anything but a text, a drawing, a file or practice. `GET /workspaces/{id}/records/{table}/{recordId}/history` has the revisions and the names of the fields. What was deleted has to come back from the trash first',
      request: {
        params: idParam('record', 'cpt_cache_aside'),
        headers: changeHeaders,
        body: body(earlierValuesSchema),
      },
      responses: answers(restoredValuesSchema, 'The fields have their earlier values'),
    }),
    async (c) => {
      const choice = c.req.valid('json');
      const editor = await editorOf(c, choice);
      return c.json(
        withVersion(c, await restoreValues(editor, c.req.valid('param').id, choice)),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/ownerless/{id}/restore',
      tags,
      summary: 'Show a text or drawing again that nothing leads to',
      description:
        'Of what `GET /workspaces/{id}/ownerless` lists. A text goes back to the concept or question that it was written for if that has no other one by now. Everything else gets a new concept',
      request: {
        params: idParam('document or drawing', 'doc_cpt_cache_aside'),
        headers: creationHeaders,
      },
      responses: answers(newOwnerSchema, 'What shows it now'),
    }),
    async (c) => c.json(await restoreOwnerless(await editorOf(c), c.req.valid('param').id), 200),
  );
