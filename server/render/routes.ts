import { createRoute, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { openRenderPageSchema } from '@/contract';
import { requireBrowser } from '../auth/access';
import { changeHeaders, editorOf, jobHeaders } from '../http/changes';
import { answers, body, createRouter, type AppEnv } from '../http/router';
import { idParam } from '../http/schemas';
import { publicAddress } from '../public/address';
import { findPublic, listShared } from '../public/links';
import { ApiError } from '../http/errors';
import { addPage, changePage, listPages, removePage } from './pages';
import { createTicket, TICKET_IN_ADDRESS } from './passes';
import { addPageFor, changePageFor, ONLY_HE_PUBLISHES, removePageFor } from './programs';
import { newPageSchema, pageChangeSchema, renderPageSchema, renderPagesSchema } from './schema';

const tags = ['Render'];
const params = idParam('page', 'pag_0a1b2c3d4e5f');

/** What the app does goes straight into the list. What a program does belongs to a job (`programs.ts`). */
const isProgram = (c: Context<AppEnv>): boolean => c.get('session').kind !== 'browser';

export const renderRoutes = createRouter();
// The address that this answers is for the browser of the user, and for nobody else.
renderRoutes.use('/render/open', requireBrowser);
renderRoutes
  .openapi(
    createRoute({
      method: 'get',
      path: '/render/pages',
      tags,
      summary: 'All pages, the concepts that are shared, and the address at which they are',
      description:
        'The pages belong to no workspace, and nothing else in HaoStudy knows of them. Only the user shares a concept or stops that, in the app',
      responses: answers(renderPagesSchema, 'The address, the pages and the concepts'),
    }),
    async (c) => {
      const { DB } = c.env;
      const [pages, concepts] = await Promise.all([listPages(DB), listShared(DB)]);
      return c.json({ address: publicAddress(c.env, c.req.url), pages, concepts }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/render/pages',
      tags,
      summary: 'Add a page',
      description:
        'Only the user can open it. First store its HTML with PUT /files/{sha256}, where sha256 is the checksum of the file. Choose the `id` yourself, a new one for each page: the same request with the same one makes one page',
      request: { headers: jobHeaders, body: body(newPageSchema) },
      responses: answers(renderPageSchema, 'The new page'),
    }),
    async (c) => {
      const draft = c.req.valid('json');
      if (!isProgram(c)) return c.json(await addPage(c.env.DB, draft), 200);
      return c.json((await addPageFor(await editorOf(c), draft)).page, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/render/pages/{id}',
      tags,
      summary: 'Change a page',
      description:
        'Only what is sent changes. A program that replaces the HTML sends the `sha256` that it has read as If-Match. Who can open a page, and the link of one that is public, only the user changes, in the app',
      request: { params, headers: changeHeaders, body: body(pageChangeSchema) },
      responses: answers(renderPageSchema, 'The page as it is now'),
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      const { isPublic, ...change } = c.req.valid('json');
      if (!isProgram(c))
        return c.json(await changePage(c.env.DB, id, { ...change, isPublic }), 200);
      if (isPublic !== undefined) throw new ApiError('forbidden', ONLY_HE_PUBLISHES);
      const editor = await editorOf(c, change);
      return c.json(await changePageFor(editor, id, change, editor.expected?.[0]), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/render/open',
      tags: ['Synchronization'],
      summary:
        'Where this browser can open a page. The address of a private one has a ticket in it that is valid for a minute and once',
      request: { body: body(openRenderPageSchema) },
      responses: answers(z.object({ url: z.string() }), 'The address to go to'),
    }),
    async (c) => {
      const { link } = c.req.valid('json');
      const { DB } = c.env;
      const url = new URL(`/${link}`, publicAddress(c.env, c.req.url));
      if (!(await findPublic(DB, link))) {
        const ticket = await createTicket(DB, link, c.get('session').id);
        if (!ticket) throw new ApiError('not_found', 'There is no page with this link any more');
        url.searchParams.set(TICKET_IN_ADDRESS, ticket);
      }
      return c.json({ url: url.href }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/render/pages/{id}',
      tags,
      summary: 'Delete a page',
      description:
        'There is no trash for it: in the app, this is final. What a program has deleted comes back when its job is undone, for the user alone',
      request: { params, headers: jobHeaders },
      responses: answers(
        z.object({ done: z.literal(true) }).meta({ example: { done: true } }),
        'It is gone',
      ),
    }),
    async (c) => {
      const { id } = c.req.valid('param');
      if (isProgram(c)) await removePageFor(await editorOf(c), id);
      else await removePage(c.env.DB, id);
      return c.json({ done: true as const }, 200);
    },
  );
