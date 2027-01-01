import type { AiJobChanges, AiJobPage, UndoProgress } from '@/contract';
import type { Id } from '@/domain';
import type { UndoDirection, JobFilter } from './gateway/activity';
import { tellNumbered } from './numbered-names';
import { getGateway, persistence } from './persistence';
import { exchangeNow } from './settings';
import { checkNow } from './sync';

/** What AIs have done, a page at a time. What this tab has changed a moment ago is part of the answer. */
export async function readAiJobs(filter: JobFilter, offset = 0): Promise<AiJobPage> {
  await persistence.flush();
  return getGateway().activity.readJobs(filter, offset);
}

/** Null when it is not there any more. */
export async function readAiJob(id: Id, offset = 0): Promise<AiJobChanges | null> {
  await persistence.flush();
  return getGateway().activity.readJob(id, offset);
}

/** What undoing or bringing back has done, all steps together. */
export type TakenBack = Omit<UndoProgress, 'left'>;

/**
 * Undoes what an AI has done, or brings it back. The server does it, because only it knows all versions, and then this
 * tab shows it. When it fails in the middle, what was done until then stays, and calling it again goes on. `onProgress`
 * hears how many things are still to come. Null when there is no such job any more.
 */
export async function takeBackAiJob(
  id: Id,
  direction: UndoDirection,
  onProgress: (left: number) => void,
): Promise<TakenBack | null> {
  // The server leaves alone what the user has changed since, so it has to know all of it.
  if (!(await persistence.flush())) {
    throw new Error(
      'Not everything that you have changed is saved yet, so nothing was touched. Try it again when it is',
    );
  }
  let [changed, stayCount] = [0, 0];
  const stays: UndoProgress['stays'] = [];
  const renamed: UndoProgress['renamed'] = [];
  try {
    for (;;) {
      const done = await getGateway().activity.takeBack(id, direction);
      if (!done) return null;
      changed += done.changed;
      stayCount += done.stayCount;
      stays.push(...done.stays);
      renamed.push(...done.renamed);
      if (done.left === 0) return { changed, stays, stayCount, renamed, job: done.job };
      onProgress(done.left);
    }
  } finally {
    await Promise.all([checkNow(), exchangeNow()]);
    tellNumbered(renamed);
  }
}
