import { env } from 'cloudflare:workers';
import { TABLE_NAMES } from '@/contract';
import { openJob } from '../activity/jobs';
import { actorOf } from '../auth/access';
import type { Session } from '../auth/sessions';
import { edit } from '../shared/edit';
import { all } from '../shared/selection';
import type { WorkingCopy } from '../shared/working-copy';

/**
 * Changes something with the operations of the app: for the user (null), or as an AI for one of his requests. AIs could draw until December 2026, and what they did
 * then can still be undone, so tests make such jobs with this.
 */
export async function changeAs<T>(
  by: { session: Session; job: string } | null,
  action: (copy: WorkingCopy) => T,
  db = env.DB,
): Promise<T> {
  let result: T;
  await edit(
    {
      db,
      actor: by ? actorOf(by.session) : 'browser',
      job: by && (await openJob(db, by.session, by.job)),
      expected: null,
      repeatable: null,
    },
    {
      load: TABLE_NAMES.map((table) => all(table)),
      change: (copy) => {
        result = action(copy);
        return {};
      },
    },
  );
  return result!;
}
