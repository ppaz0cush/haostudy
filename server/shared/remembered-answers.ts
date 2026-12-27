import { nowIso } from '@/domain';
import { ApiError } from '../http/errors';

/** Tells a request that is sent again from one that is meant to do something new. */
export interface Repeatable {
  /** Who sends it: different programs may choose the same key. */
  sessionId: string;
  key: string;
  /** A checksum of what is asked for. Null when that is the key, because nobody has chosen one: see `UNDISTURBED`. */
  request: string | null;
  /** What an AI has done belongs to a job, which its answer names. */
  job?: string;
}

/** Nobody repeats a request because of a lost answer after this time. */
const REMEMBERED_FOR = 24 * 60 * 60_000;

/** An AI repeats its call at once. Later, it wants the same thing again. */
const REPEATED_WITHIN = 10 * 60_000;

const REPEATED =
  'The same call was carried out a moment ago, and this is its answer. Nothing was done a second time';

const CURRENT = "(SELECT id FROM workspaces WHERE status = 'current')";

/**
 * An AI does not choose a key, so a call is recognized by what it says. The same words can also mean that something was changed back in between, and has to be
 * done again. So the answer only counts while everything is as it was afterwards: what was created or is part of the answer is not deleted, and nobody has touched
 * the rest. `request` says where in the log the change is.
 */
const UNDISTURBED = `request->>0 = ${CURRENT} AND NOT EXISTS (
  SELECT 1 FROM changes later WHERE later.workspace_id = ${CURRENT} AND later.revision > request->>1 AND (
    (later.kind = 'delete' AND instr(answer, later.record_id) > 0)
    OR EXISTS (SELECT 1 FROM changes made WHERE made.workspace_id = later.workspace_id AND made.revision = request->>1
      AND made.table_name = later.table_name AND made.record_id = later.record_id
      AND (made.kind <> 'create' OR later.kind = 'delete'))))`;

export function findAnswer(db: D1Database, repeatable: Repeatable | null): D1PreparedStatement {
  const isRecognized = repeatable?.request === null;
  return db
    .prepare(
      `SELECT request, answer FROM remembered_answers
       WHERE session_id = ?1 AND key = ?2 AND at > ?3 ${isRecognized ? `AND ${UNDISTURBED}` : ''}`,
    )
    .bind(
      repeatable?.sessionId ?? '',
      repeatable?.key ?? '',
      isRecognized ? new Date(Date.now() - REPEATED_WITHIN).toISOString() : '',
    );
}

/** The answer that this request got before; null when it is new. */
export function readAnswer(result: D1Result | undefined, repeatable: Repeatable | null): unknown {
  const [row] = (result?.results ?? []) as { request: string; answer: string }[];
  if (!row || !repeatable) return null;
  if (repeatable.request !== null && row.request !== repeatable.request) {
    throw new ApiError(
      'bad_request',
      'This Idempotency-Key was already used for another request. Choose a new one for every change, and only send the same one again to repeat the same request',
    );
  }
  const answer: unknown = JSON.parse(row.answer);
  return repeatable.request === null ? { ...(answer as object), repeated: REPEATED } : answer;
}

/** An answer can contain text that the user deletes for good afterwards, so it must not stay. */
export const forgetOldAnswers = (db: D1Database): D1PreparedStatement =>
  db
    .prepare('DELETE FROM remembered_answers WHERE at < ?1')
    .bind(new Date(Date.now() - REMEMBERED_FOR).toISOString());

/** Has to be stored together with the change. Otherwise one of both could get lost. */
export const rememberAnswer = (
  db: D1Database,
  { sessionId, key, request, job }: Repeatable,
  answer: object,
): D1PreparedStatement[] => [
  forgetOldAnswers(db),
  db
    .prepare(
      `INSERT OR REPLACE INTO remembered_answers (session_id, key, request, answer, at)
       VALUES (?1, ?2, coalesce(?3, (SELECT json_array(id, revision) FROM workspaces WHERE status = 'current')), ?4, ?5)`,
    )
    .bind(sessionId, key, request, JSON.stringify({ ...answer, job }), nowIso()),
];
