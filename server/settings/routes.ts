import { createRoute, z } from '@hono/zod-openapi';
import { settingsSchema, storageUseSchema } from '@/contract';
import { editorOf, jobHeaders } from '../http/changes';
import { answers, body, createRouter } from '../http/router';
import { changeSettings, readSettings } from './settings';
import { readStorageUse } from './storage';

const tags = ['Settings'];
const settings = z.object({ settings: settingsSchema });

export const settingsRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/settings',
      tags,
      summary: 'What the user has chosen, the same on all computers',
      responses: answers(settings, 'Each setting that was changed, by its name'),
    }),
    async (c) => c.json({ settings: await readSettings(c.env.DB) }, 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/settings',
      tags,
      summary: 'Changes some settings and leaves the others as they are',
      request: { headers: jobHeaders, body: body(settings) },
      responses: answers(settings, 'All settings, as they are now'),
    }),
    async (c) => {
      await changeSettings(await editorOf(c), c.req.valid('json').settings);
      return c.json({ settings: await readSettings(c.env.DB) }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/storage',
      tags,
      summary: 'How much space the database and the files use, in bytes',
      responses: answers(storageUseSchema, 'What is used, and how much there is'),
    }),
    async (c) => c.json(await readStorageUse(c.env), 200),
  );
