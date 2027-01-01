import { create } from 'zustand';
import type { AiJob } from '@/contract';
import { takeBackAiJob, useSharing, type UndoDirection } from '@/data';
import type { Id } from '@/domain';
import { reasonOf } from '@/shared/lib/format';
import { tell } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { describeOutcome, nameOfJob, sayWhoReads } from './outcome';

export interface RunningJob {
  direction: UndoDirection;
  /** How many things are still to come. Null until the server has said it. */
  left: number | null;
}

/** It goes on when the user leaves the page, and is still shown when he comes back. */
const useRunning = create<{ jobs: Readonly<Record<Id, RunningJob>>; finished: number }>()(() => ({
  jobs: {},
  finished: 0,
}));

export const useRunningJob = (id: Id): RunningJob | undefined => useRunning(({ jobs }) => jobs[id]);
/** Changes whenever one was undone or brought back. */
export const useFinishedCount = (): number => useRunning(({ finished }) => finished);

const show = (id: Id, running: RunningJob): void =>
  useRunning.setState(({ jobs }) => ({ jobs: { ...jobs, [id]: running } }));
const finish = (id: Id): void =>
  useRunning.setState(({ jobs, finished }) => ({
    jobs: Object.fromEntries(Object.entries(jobs).filter(([other]) => other !== id)),
    finished: finished + 1,
  }));

/** Undoes everything that a job has done, or brings it back, and says what came of it. */
export async function takeBack(job: AiJob, direction: UndoDirection): Promise<void> {
  if (useRunning.getState().jobs[job.id]) return;
  show(job.id, { direction, left: null });
  let hasBegun = false;
  try {
    const done = await takeBackAiJob(job.id, direction, (left) => {
      hasBegun = true;
      show(job.id, { direction, left });
    });
    if (!done) {
      void tell(
        'This entry does not exist any more',
        'Nothing was changed. Entries disappear when all data is replaced, for example by a backup.',
      );
      return;
    }
    const { conceptIds } = useSharing.getState();
    const outcome = describeOutcome(job, direction, done);
    const { title } = outcome;
    const readers =
      done.changed > 0 ? sayWhoReads(done.job.things, (id) => conceptIds.has(id)) : '';
    const description = `${outcome.description}${readers}`;
    if (direction === 'bring-back' && done.stayCount > 0) {
      // Unlike what was not undone, it is not shown anywhere else.
      void tell(title, description);
      return;
    }
    const isUndo = direction === 'undo';
    const canReturn = isUndo ? done.job.canBringBack : done.job.canUndo;
    toast({
      id: job.id,
      title,
      description,
      ...(canReturn && {
        action: {
          label: isUndo ? 'Bring back' : 'Undo all',
          onClick: () => void takeBack(done.job, isUndo ? 'bring-back' : 'undo'),
        },
      }),
    });
  } catch (error) {
    void tell(...describeFailure(job, direction, hasBegun, reasonOf(error)));
  } finally {
    finish(job.id);
  }
}

function describeFailure(
  job: AiJob,
  direction: UndoDirection,
  hasBegun: boolean,
  reason: string,
): [title: string, description: string] {
  const [undone, again] =
    direction === 'undo' ? ['undone', 'Undo the rest'] : ['brought back', 'Bring back'];
  return hasBegun
    ? [
        `Only a part is ${undone}`,
        `${reason} Nothing is lost. “${again}” goes on where it stopped.`,
      ]
    : [`This could not be ${undone}: ${nameOfJob(job)}`, reason];
}
