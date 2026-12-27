import { z } from '@hono/zod-openapi';
import { getOverview } from '../../overview/overview';
import { defineTool } from '../tool';

export const getOverviewTool = defineTool({
  name: 'get_overview',
  title: 'Overview',
  description:
    'Start here. What the words mean, how much there is, all topics and kinds of connection with their ids, and how well the user knows each topic. `mayChange` says whether the user has allowed you to change something.',
  effect: 'reads',
  input: z.strictObject({}),
  covers: ['GET /overview'],
  run: async ({ env, session }) => ({
    ...(await getOverview(env.DB)),
    mayChange: session.permission === 'write',
  }),
});
