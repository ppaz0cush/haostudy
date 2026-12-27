import { createRoute, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import type { UndoProgress } from '@/contract';
import type { Id } from '@/domain';
import { actorOf } from '../auth/access';
import { answers, createRouter, type AppEnv } from '../http/router';
import { idParam, pageQuery } from '../http/schemas';
import { readJobChanges } from './detail';
import { listJobs } from './list';
import { jobChangesSchema, jobFilter, jobPageSchema, undoProgressSchema } from './schema';
import { describeProgress } from './stays';
import { takeBack } from './undo';

const tags = ['AI activity'];
const params = idParam('job', 'job_5b0f6a52-1f0e-4a3c-8a44-0a1de1d0c7b2');
const AGAIN =
  'A large job takes several requests: send it again until `left` is 0. It is safe to repeat';
const inTheApp = (what: string) => `Only the user can do it, in the app, when ${what}.`;

export const activityRoutes = createRouter()
  .openapi(
    createRoute({
      method: 'get',
      path: '/ai-activity',
      tags,
      summary: 'List what AIs and programs have changed',
      description:
        'The latest first. Everything that one of them has changed for one request of the user is one job',
      request: { query: z.strictObject({ ...jobFilter, ...pageQuery }) },
      responses: answers(jobPageSchema, 'One page of jobs'),
    }),
    async (c) => {
      const { actor, record, ...page } = c.req.valid('query');
      return c.json(await listJobs(c.env.DB, page, { actor, record }), 200);
    },
  )
  .openapi(
    createRoute({
      method: 'get',
      path: '/ai-activity/{id}',
      tags,
      summary: 'Everything that a job has changed',
      description:
        'What has stayed when it was undone comes first, with the reason. Of a text there are only the numbers of its versions',
      request: { params, query: z.strictObject(pageQuery) },
      responses: answers(jobChangesSchema, 'The job, and one page of what it has changed'),
    }),
    async (c) =>
      c.json(await readJobChanges(c.env.DB, c.req.valid('param').id, c.req.valid('query')), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/ai-activity/{id}/undo',
      tags,
      summary: 'Take back everything that a job has changed',
      description: `What the user or somebody else has changed since stays as it is, and \`stays\` says why. What the job has created goes into the trash. ${inTheApp('the job has recorded practice')} ${AGAIN}`,
      request: { params },
      responses: answers(undoProgressSchema, 'What was taken back, and what stays'),
    }),
    async (c) => c.json(await answer(c, c.req.valid('param').id, false), 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/ai-activity/{id}/bring-back',
      tags,
      summary: 'Bring back what undoing a job has taken back',
      description: `What was changed since the undoing stays as it is; only this answer says why. ${inTheApp('he has undone it himself')} ${AGAIN}`,
      request: { params },
      responses: answers(undoProgressSchema, 'What was brought back, and what stays'),
    }),
    async (c) => c.json(await answer(c, c.req.valid('param').id, true), 200),
  );

async function answer(
  { env, get }: Context<AppEnv>,
  id: Id,
  isBringingBack: boolean,
): Promise<UndoProgress> {
  const progress = await takeBack(env.DB, id, isBringingBack, actorOf(get('session')));
  return describeProgress(env.DB, id, progress);
}
