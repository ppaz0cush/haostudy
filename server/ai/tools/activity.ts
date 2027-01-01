import { z } from '@hono/zod-openapi';
import { readJobChanges } from '../../activity/detail';
import { listJobs } from '../../activity/list';
import { jobFilter } from '../../activity/schema';
import { describeProgress } from '../../activity/stays';
import { takeBack } from '../../activity/undo';
import { actorOf } from '../../auth/access';
import { pageQuery } from '../../http/schemas';
import { findAllPublic } from '../../public/links';
import { defineTool, forEachWorkspace } from '../tool';

/** Even with long titles, so many fit into an answer. */
const AT_ONCE = 20;
const EXPLAINED = 25;

export const listAiActivityTool = defineTool({
  name: 'list_ai_activity',
  title: 'AI activity',
  description: `What AIs and other programs have changed for the user. Everything that one of them has changed for one request of the user is one job. The first one is the job that was changed, undone or brought back last, and it says by whom. The user sees the same in the app, on the page /ai-activity.

With \`job\` you see everything in one of them: what was created, changed and deleted, which fields from what to what, and what has stayed when it was undone, with the reason. Of a text there are only the numbers of its versions.`,
  effect: 'reads',
  input: z.strictObject({
    job: z.string().optional().meta({ description: 'The id of a job, to see everything in it' }),
    ...jobFilter,
    limit: pageQuery.limit
      .unwrap()
      .max(AT_ONCE)
      .default(AT_ONCE)
      .meta({ description: 'How many jobs, or changes of one job, at most' }),
    offset: pageQuery.offset,
  }),
  covers: ['GET /ai-activity', 'GET /ai-activity/{id}'],
  async run({ env }, { job, actor, record, ...page }) {
    if (!job) return listJobs(env.DB, page, { actor, record });
    return readJobChanges(env.DB, job, page);
  },
});

const undoInput = z.strictObject({
  job: z.string().meta({ description: 'The id of the job, see list_ai_activity' }),
  bringBack: z.boolean().default(false).meta({
    description: 'true: brings back what undoing this job has taken back',
  }),
});

/** Undoing is part of the job that is undone, and no new one. */
export const undoAiJobTool = forEachWorkspace({
  name: 'undo_ai_job',
  title: 'Undo all of a job',
  description: `Takes back everything that a job has changed, also a job of another AI. Only do it when the user asks for it. What was changed since, by him or somebody else, stays as it is, and \`stays\` says what that is and why; tell him about it. Only when \`job\` is there, it is certain who has changed it. What the job has created goes into the trash. \`readByOthers\` names pages that he has shared, and everybody who has their link sees them as they are now: tell him, because something that he did not want to show can be back.

A large job takes several calls: call it again with the same input until \`left\` is 0. It is safe to repeat. With \`bringBack\` everything returns. What he has undone himself (\`undoneBy\` in list_ai_activity is a browser) stays undone, unless he asks for exactly that.`,
  effect: 'changes',
  input: undoInput,
  covers: ['POST /ai-activity/{id}/undo', 'POST /ai-activity/{id}/bring-back'],
  async run({ env, session }, input) {
    const { job, bringBack } = undoInput.parse(input);
    const progress = await takeBack(env.DB, job, bringBack, actorOf(session));
    const answer = await describeProgress(env.DB, job, progress);
    const concepts = new Map(
      answer.job.things.flatMap((thing) =>
        [thing, thing.of].flatMap((one) => (one?.type === 'concept' ? [[one.id, one.title]] : [])),
      ),
    );
    const shared = await findAllPublic(env.DB, [...concepts.keys()]);
    return {
      ...answer,
      stays: answer.stays.slice(0, EXPLAINED),
      ...(shared.size > 0 && { readByOthers: [...shared].map((id) => concepts.get(id)) }),
    };
  },
});
