import { createRoute, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import {
  activateRequestSchema,
  importRequestSchema,
  newWorkspaceSchema,
  positionSchema,
  saveRequestSchema,
  TABLE_NAMES,
  type Delta,
  type FoundRecord,
  type RecordChange,
  type RecordPage,
  type SaveRequest,
  type StartOver,
  type WireRecord,
  type WorkspaceInfo,
} from '@/contract';
import type { Leading } from '@/domain';
import { actorOf, requireBrowser } from '../auth/access';
import { ApiError } from '../http/errors';
import { answers, body, createRouter, described, sendJson, type AppEnv } from '../http/router';
import { parseLeading, prepareLeading } from '../mentions/leading';
import { findRecords, readPage, readRecords } from '../records/read';
import { requireValid } from '../records/validate';
import { readDelta } from './delta';
import { importRecords } from './import';
import { alignKinds, saveChanges } from './save';
import {
  activateWorkspace,
  createWorkspace,
  deleteWorkspace,
  describeCurrentWorkspace,
  isCurrent,
  positionOf,
  requireWorkspace,
} from './workspaces';

const tags = ['Synchronization'];
const id = z.string().meta({ description: 'The id of a workspace, see `GET /workspace`' });
const table = z.enum(TABLE_NAMES);
const done = z.object({ done: z.literal(true) });
const record = described<WireRecord>('A record as it is stored');
const sizeOf = (c: Context<AppEnv>) =>
  Number(c.req.header('Content-Length') ?? Number.POSITIVE_INFINITY);

/** When the app is opened, the main workspace and Draft get the same kinds of connection. Nothing may keep it from opening. */
async function alignWhenOpening(c: Context<AppEnv>): Promise<boolean> {
  const session = c.get('session');
  if (session.kind !== 'browser') return false;
  return alignKinds(c.env.DB, actorOf(session)).catch((error: unknown) => {
    console.warn(error);
    return false;
  });
}

/** What the app itself uses. Programs are better served by the endpoints for concepts, questions and so on. */
export const workspaceRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/workspace',
      tags,
      summary: 'The current data: its id, its position, and earlier states that are kept',
      responses: answers(
        described<WorkspaceInfo>('The current workspace'),
        'The current workspace. "not_found" while there is no data at all',
      ),
    }),
    async (c) => {
      const { DB } = c.env;
      const [found, wasAligned] = await Promise.all([
        describeCurrentWorkspace(DB),
        alignWhenOpening(c),
      ]);
      const workspace = wasAligned ? await describeCurrentWorkspace(DB) : found;
      if (!workspace) throw new ApiError('not_found', 'There is no data yet');
      return c.json(workspace, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/workspaces',
      tags,
      summary:
        'Creates an empty workspace to import data into, or finds the one of an import that was interrupted. Nobody sees it until it is activated',
      request: { body: body(newWorkspaceSchema) },
      responses: answers(z.object({ id }), 'The workspace to fill'),
    }),
    async (c) => {
      const { source, content } = c.req.valid('json');
      return c.json({ id: await createWorkspace(c.env.DB, source, content) }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/workspaces/{id}/import',
      tags,
      summary: 'Adds records to a workspace that is not activated yet. Can be repeated',
      request: { params: z.object({ id }), body: body(importRequestSchema) },
      responses: answers(done, 'The records are stored'),
    }),
    async (c) => {
      const { table: name, part, records } = c.req.valid('json');
      const values = records as unknown as WireRecord[];
      if (part === 'records') {
        const changes = values.map((value) => ({ table: name, id: value.id, value }));
        requireValid(changes, sizeOf(c));
      }
      const { id: workspaceId } = c.req.valid('param');
      await importRecords(c.env.DB, workspaceId, name, part, values, actorOf(c.get('session')));
      return c.json({ done: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/workspaces/{id}/activate',
      tags,
      summary:
        'Makes a workspace the current one, and keeps the one before. Not possible with a key',
      middleware: requireBrowser,
      request: { params: z.object({ id }), body: body(activateRequestSchema) },
      responses: answers(done, 'It is the current workspace now'),
    }),
    async (c) => {
      await activateWorkspace(c.env.DB, c.req.valid('param').id, c.req.valid('json').counts);
      return c.json({ done: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/workspaces/{id}',
      tags,
      summary: 'Deletes an earlier state of the data for good. Not possible with a key',
      middleware: requireBrowser,
      request: { params: z.object({ id }) },
      responses: answers(done, 'It is deleted'),
    }),
    async (c) => {
      const workspace = await requireWorkspace(c.env.DB, c.req.valid('param').id);
      await deleteWorkspace(c.env.DB, workspace.id);
      return c.json({ done: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/workspaces/{id}/records/{table}',
      tags,
      summary: 'All records of one kind, page by page',
      request: {
        params: z.object({ id, table }),
        query: z.object({
          after: z.string().default('').meta({ description: 'The `next` of the page before' }),
          limit: z.coerce.number().int().min(1).max(5000).default(2500),
        }),
      },
      responses: answers(described<RecordPage>('A page of records'), 'Ordered by id'),
    }),
    async (c) => {
      const { id: workspaceId, table: name } = c.req.valid('param');
      const { after, limit } = c.req.valid('query');
      const { records, next } = await readPage(c.env.DB, workspaceId, name, after, limit);
      const list = records.map((row) => row.record).join(',');
      return sendJson(c, `{"records":[${list}],"next":${JSON.stringify(next)}}`);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/workspaces/{id}/records/{table}/{recordId}',
      tags,
      summary: 'One record',
      request: { params: z.object({ id, table, recordId: z.string() }) },
      responses: answers(z.object({ value: record }), 'The record'),
    }),
    async (c) => {
      const { id: workspaceId, table: name, recordId } = c.req.valid('param');
      const [found] = await readRecords(c.env.DB, workspaceId, name, [recordId]);
      if (!found) throw new ApiError('not_found', 'This record is not stored');
      return sendJson(c, `{"value":${found.record}}`);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/workspaces/{id}/lookup',
      tags,
      summary: 'Records as they are now, and the batch that wrote or deleted each of them',
      request: {
        params: z.object({ id }),
        body: body(
          z.object({
            records: z
              .array(z.object({ table, id: z.string() }))
              .min(1)
              .max(1000),
          }),
        ),
      },
      responses: answers(
        z.object({ records: z.array(described<FoundRecord>('A record')) }),
        'One entry for each, also when it does not exist',
      ),
    }),
    async (c) => {
      const { records } = c.req.valid('json');
      return sendJson(c, await findRecords(c.env.DB, c.req.valid('param').id, records));
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/workspaces/{id}/links',
      tags,
      summary: 'The texts and drawings that lead to any of these concepts, by what they belong to',
      request: {
        params: z.object({ id }),
        body: body(z.object({ conceptIds: z.array(z.string()).max(20_000) })),
      },
      responses: answers(
        z.object({ links: z.array(described<Leading>('What leads to some of them')) }),
        'Only of what exists, and without what is in the trash. The same can be named twice',
      ),
    }),
    async (c) => {
      const { conceptIds } = c.req.valid('json');
      const query = prepareLeading(c.env.DB, c.req.valid('param').id, conceptIds);
      return c.json({ links: parseLeading(await query.all()) }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/workspaces/{id}/changes',
      tags,
      summary: 'What has changed since a position',
      request: {
        params: z.object({ id }),
        query: z.object({
          revision: z.coerce.number().int().min(0),
          head: positionSchema.shape.head,
        }),
      },
      responses: answers(
        described<Delta | StartOver>(
          'The changes, or `reload` when everything must be loaded again',
        ),
        'The changes and the new position',
      ),
    }),
    async (c) => {
      const since = c.req.valid('query');
      const workspace = await requireWorkspace(c.env.DB, c.req.valid('param').id);
      if (!isCurrent(workspace)) {
        throw new ApiError('workspace_replaced', 'All data was replaced since then');
      }
      const isUpToDate = workspace.revision === since.revision && workspace.head === since.head;
      // The usual answer, many times a day. It must not cost more than one row.
      if (isUpToDate) return c.json({ ...positionOf(workspace), changes: [] }, 200);
      return sendJson(c, await readDelta(c.env.DB, workspace, since));
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/workspaces/{id}/changes',
      tags,
      summary: 'Stores changes, all or none of them, if nothing else was stored since `since`',
      // It can also delete files, which neither the trash nor the history has. Programs have routes of their own.
      middleware: requireBrowser,
      request: { params: z.object({ id }), body: body(saveRequestSchema) },
      responses: answers(
        positionSchema,
        'The new position. "behind" comes with everything that the client has missed',
      ),
    }),
    async (c) => {
      const request = c.req.valid('json') as unknown as SaveRequest;
      requireValid(request.changes, sizeOf(c));
      const ids = new Set(request.changes.map((change: RecordChange) => change.id));
      if (ids.size < request.changes.length) {
        throw new ApiError('bad_request', 'A batch can only contain one change for each record');
      }
      const { id: workspaceId } = c.req.valid('param');
      const actor = actorOf(c.get('session'));
      return c.json(await saveChanges(c.env.DB, workspaceId, request, actor), 200);
    },
  );
