import type { AiJobChanges, AiJobPage, UndoProgress } from '@/contract';
import type { Id } from '@/domain';

export interface JobFilter {
  /** Only what this AI or program has done, named as in `AiJob.actor`. */
  actor?: string | undefined;
  /** Only what has changed this, its text or a drawing in it. */
  record?: Id | undefined;
}

export type UndoDirection = 'undo' | 'bring-back';

/** What AIs and programs have changed for the user, one job for each of his requests. */
export interface ActivityGateway {
  /** Latest first. */
  readJobs(filter: JobFilter, offset: number): Promise<AiJobPage>;
  /** Null when there is no such job, for example because all data was replaced since. Below as well. */
  readJob(id: Id, offset: number): Promise<AiJobChanges | null>;
  /** Does a part of it. Ask again until nothing is `left`. */
  takeBack(id: Id, direction: UndoDirection): Promise<UndoProgress | null>;
}
