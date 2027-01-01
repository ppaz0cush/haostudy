import { createRoute, z } from '@hono/zod-openapi';
import {
  newRenderPageSchema,
  renderPageChangeSchema,
  type RenderPage,
  type RenderPages,
} from '@/contract';
import { requireBrowser } from '../auth/access';
import { answers, body, createRouter, described } from '../http/router';
import { addPage, changePage, listPages, removePage } from './pages';
import { publicAddress } from '../public/address';

const tags = ['Render'];
const page = described<RenderPage>('The page as it is now');
const params = z.object({ id: z.string() });

/** For the user himself, in the app. He has decided that no AI and no program gets in here. */
export const renderRoutes = createRouter();
renderRoutes.use('/render/*', requireBrowser);
renderRoutes
  .openapi(
    createRoute({
      method: 'get',
      path: '/render/pages',
      tags,
      summary: 'All pages, and the address at which everybody can open them',
      responses: answers(described<RenderPages>('The address and the pages'), 'The newest first'),
    }),
    async (c) =>
      c.json({ address: publicAddress(c.env, c.req.url), pages: await listPages(c.env.DB) }, 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/render/pages',
      tags,
      summary: 'Adds a page that everybody can open. Its HTML is stored before, with PUT /files',
      request: { body: body(newRenderPageSchema) },
      responses: answers(page, 'The new page'),
    }),
    async (c) => c.json(await addPage(c.env.DB, c.req.valid('json')), 200),
  )
  .openapi(
    createRoute({
      method: 'patch',
      path: '/render/pages/{id}',
      tags,
      summary: 'Changes the title, the link or the HTML of a page, or whether it is archived',
      request: { params, body: body(renderPageChangeSchema) },
      responses: answers(page, 'The changed page'),
    }),
    async (c) =>
      c.json(await changePage(c.env.DB, c.req.valid('param').id, c.req.valid('json')), 200),
  )
  .openapi(
    createRoute({
      method: 'delete',
      path: '/render/pages/{id}',
      tags,
      summary: 'Deletes a page for good. Nobody can open it any more',
      request: { params },
      responses: answers(z.object({ done: z.literal(true) }), 'It is gone'),
    }),
    async (c) => {
      await removePage(c.env.DB, c.req.valid('param').id);
      return c.json({ done: true as const }, 200);
    },
  );
