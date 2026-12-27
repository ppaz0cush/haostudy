import { toPlainLine } from '@/contract';
import { nowIso } from '@/domain';
import { actorOf } from '../auth/access';
import type { Session } from '../auth/sessions';
import { CURRENT_WORKSPACE } from '../shared/selection';

/** Everything that an AI does because the user has asked it for one thing. He can take all of it back at once. */
export interface Job {
  id: string;
  /** What the user has asked for, as the AI says it; empty when a program has not said it. */
  title: string;
  sessionId: string;
}

/** After a pause of this length, the same words are about something new. */
const LONGEST_PAUSE = 2 * 60 * 60_000;

/** The latest job of an AI with this title, if it can still go on. */
const OPEN = `workspace_id = ${CURRENT_WORKSPACE} AND undone_at IS NULL AND changed_at > ?1 AND id =
  (SELECT id FROM ai_jobs WHERE workspace_id = ${CURRENT_WORKSPACE} AND session_id = ?2 AND title = ?3
   ORDER BY started_at DESC LIMIT 1)`;

/**
 * The job that a change belongs to, by its id or by what it is about: one that goes on, or a new one. Requests that arrive
 * together find the same one, because the database looks and creates in one step.
 */
export async function openJob(db: D1Database, session: Session, name: string): Promise<Job> {
  const title = /^job_[\w-]+$/.test(name) ? await titleOf(db, name) : toPlainLine(name);
  const now = nowIso();
  const since = new Date(Date.parse(now) - LONGEST_PAUSE).toISOString();
  const id = `job_${crypto.randomUUID()}`;
  const [, found] = await db.batch<{ id: string }>([
    db
      .prepare(
        `INSERT INTO ai_jobs (workspace_id, id, session_id, actor, title, started_at, changed_at)
         SELECT w.id, ?4, ?2, ?5, ?3, ?6, ?6 FROM workspaces w
         WHERE w.status = 'current' AND NOT EXISTS (SELECT 1 FROM ai_jobs WHERE ${OPEN})`,
      )
      .bind(since, session.id, title, id, actorOf(session), now),
    db.prepare(`SELECT id FROM ai_jobs WHERE ${OPEN}`).bind(since, session.id, title),
  ]);
  // Without any data there is no job either, and whoever wants to change something will hear about that.
  return { id: found?.results[0]?.id ?? id, title, sessionId: session.id };
}

/** An AI goes on with a job by its id. When that one is closed, or belongs to another AI, a new one says the same. */
const titleOf = async (db: D1Database, id: string): Promise<string> =>
  (await db
    .prepare(`SELECT title FROM ai_jobs WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ?1`)
    .bind(id)
    .first<string>('title')) ?? '';
