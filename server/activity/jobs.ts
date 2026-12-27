import type { Session } from '../auth/sessions';

/** Everything that an AI does because the user has asked it for one thing. He can take all of it back at once. */
export interface Job {
  id: string;
  /** What the user has asked for, as the AI says it; empty when a program has not said it. */
  title: string;
  sessionId: string;
}

/** The job that a change belongs to, by its id or by what it is about: one that goes on, or a new one. */
export function openJob(_db: D1Database, { id: sessionId }: Session, name: string): Promise<Job> {
  return Promise.resolve({ id: `job_${crypto.randomUUID()}`, title: name, sessionId });
}
