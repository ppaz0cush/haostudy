import { createRoute, z } from '@hono/zod-openapi';
import { currentSchemaVersion } from '@/contract';
import { ApiError } from '../http/errors';
import { answers, createRouter } from '../http/router';

declare const HAOSTUDY_BUILD: { commit: string; builtAt: string };

export const healthRoutes = createRouter().openapi(
  createRoute({
    method: 'get',
    path: '/health',
    tags: ['Maintenance'],
    summary: 'Whether the server and its database work, and which version is running',
    security: [],
    responses: answers(
      z.object({
        status: z.literal('ok'),
        commit: z.string(),
        builtAt: z.string(),
        dataVersion: z.int(),
        environment: z.string(),
      }),
      'Everything works',
    ),
  }),
  async (c) => {
    try {
      await c.env.DB.prepare('SELECT id FROM workspaces LIMIT 1').first();
    } catch (error) {
      if (!String(error).includes('no such table')) throw error;
      throw new ApiError('unavailable', 'The database has no tables yet: migrations are missing');
    }
    return c.json(
      {
        status: 'ok' as const,
        ...HAOSTUDY_BUILD,
        dataVersion: currentSchemaVersion(),
        environment: c.env.ENVIRONMENT,
      },
      200,
    );
  },
);
