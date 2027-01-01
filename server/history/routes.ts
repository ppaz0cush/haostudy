import { createRoute, z } from '@hono/zod-openapi';
import {
  CONTENT_TABLES,
  purgeRequestSchema,
  type ContentVersions,
  type DrawingThen,
  type OwnerlessList,
  type PastRecord,
  type RecordHistory,
  type TrashedRecord,
  type TrashPage,
} from '@/contract';
import { COLLECTION_NAMES } from '@/domain';
import { actorOf, requireBrowser } from '../auth/access';
import { answers, body, createRouter, described, sendJson } from '../http/router';
import { requireWorkspace } from '../workspaces/workspaces';
import { findDrawingsThen } from './drawings-then';
import { readOwnerless } from './ownerless';
import { deleteForGood } from './purge';
import { readHistory, readVersion, readVersions } from './records';
import { readEntry, readTrash } from './trash';

const tags = ['History and trash'];
const id = z.string().meta({ description: 'The id of a workspace, see `GET /workspace`' });
const recordId = z.string();
const content = z.object({ id, table: z.enum(CONTENT_TABLES), recordId });
const revision = z.coerce.number().int().min(0);

export const historyRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/workspaces/{id}/records/{table}/{recordId}/versions',
      tags,
      summary: 'The versions of a text or drawing: when, by whom and how large',
      request: { params: content },
      responses: answers(
        described<ContentVersions>('The present version and the earlier ones'),
        'The versions, latest first',
      ),
    }),
    async (c) => {
      const { id: workspaceId, table, recordId: record } = c.req.valid('param');
      return c.json(await readVersions(c.env.DB, workspaceId, table, record), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/workspaces/{id}/records/{table}/{recordId}/versions/{revision}',
      tags,
      summary: 'An earlier version of a text or drawing',
      request: { params: content.extend({ revision }) },
      responses: answers(
        described<PastRecord>('The record, and the version of the data format it is written in'),
        'The version',
      ),
    }),
    async (c) => {
      const { id: workspaceId, table, recordId: record, revision: wanted } = c.req.valid('param');
      return sendJson(c, await readVersion(c.env.DB, workspaceId, table, record, wanted));
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/workspaces/{id}/records/documents/{recordId}/versions/{revision}/drawings',
      tags,
      summary: 'How the drawings of a page were when it had this earlier text',
      request: { params: z.object({ id, recordId, revision }) },
      responses: answers(
        described<{ drawings: DrawingThen[] }>('Which version of each drawing that was'),
        'One for each drawing in that text',
      ),
    }),
    async (c) => {
      const { id: workspaceId, recordId: record, revision: wanted } = c.req.valid('param');
      const drawings = await findDrawingsThen(c.env.DB, workspaceId, record, wanted);
      return c.json({ drawings }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/workspaces/{id}/records/{table}/{recordId}/history',
      tags,
      summary:
        'How a record was before each of its changes, and edits that others have overruled. Texts have versions instead',
      request: {
        params: z.object({ id, table: z.enum(COLLECTION_NAMES), recordId }),
        query: z.object({ before: revision.optional() }),
      },
      responses: answers(
        described<RecordHistory>('Earlier states with who changed them and when'),
        'Earlier states, latest first',
      ),
    }),
    async (c) => {
      const { id: workspaceId, table, recordId: record } = c.req.valid('param');
      const { before } = c.req.valid('query');
      return sendJson(c, await readHistory(c.env.DB, workspaceId, table, record, before));
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/workspaces/{id}/trash',
      tags,
      summary: 'What was deleted. Everything that was deleted in one step is one entry',
      request: { params: z.object({ id }), query: z.object({ after: z.string().optional() }) },
      responses: answers(described<TrashPage>('Entries of the trash'), 'The entries, latest first'),
    }),
    async (c) => {
      const workspace = await requireWorkspace(c.env.DB, c.req.valid('param').id);
      return c.json(await readTrash(c.env.DB, workspace, c.req.valid('query').after), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/workspaces/{id}/trash/{step}',
      tags,
      summary: 'Everything in one entry of the trash, as it was before it was deleted',
      request: { params: z.object({ id, step: z.string() }) },
      responses: answers(
        described<{ records: TrashedRecord[] }>(
          'What was deleted, and what was changed because of that',
        ),
        'The records. "not_found" when everything was restored or deleted for good',
      ),
    }),
    async (c) => {
      const { id: workspaceId, step } = c.req.valid('param');
      return sendJson(c, await readEntry(c.env.DB, workspaceId, step));
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/workspaces/{id}/ownerless',
      tags,
      summary: 'Texts and drawings that belong to nothing, neither to a record nor to the trash',
      request: { params: z.object({ id }) },
      responses: answers(
        described<OwnerlessList>('Texts and drawings with how they begin'),
        'The latest of them',
      ),
    }),
    async (c) => c.json(await readOwnerless(c.env.DB, c.req.valid('param').id), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/workspaces/{id}/trash/purge',
      tags,
      summary:
        'Deletes one entry of the trash for good, or everything in it, with the texts and drawings that nothing else needs. Not possible with a key',
      middleware: requireBrowser,
      request: { params: z.object({ id }), body: body(purgeRequestSchema) },
      responses: answers(z.object({ done: z.literal(true) }), 'It is deleted'),
    }),
    async (c) => {
      const { id: workspaceId } = c.req.valid('param');
      await deleteForGood(c.env.DB, workspaceId, c.req.valid('json'), actorOf(c.get('session')));
      return c.json({ done: true as const }, 200);
    },
  );
