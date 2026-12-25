import { nowIso } from '@/domain';
import { ApiError } from '../http/errors';

/** Tells a request that is sent again from one that is meant to do something new. */
export interface Repeatable {
  /** Who sends it: different programs may choose the same key. */
  sessionId: string;
  key: string;
  /** A checksum of what is asked for. */
  request: string;
}

/** Nobody repeats a request because of a lost answer after this time. */
const REMEMBERED_FOR = 24 * 60 * 60_000;

export const findAnswer = (db: D1Database, repeatable: Repeatable | null): D1PreparedStatement =>
  db
    .prepare('SELECT request, answer FROM remembered_answers WHERE session_id = ?1 AND key = ?2')
    .bind(repeatable?.sessionId ?? '', repeatable?.key ?? '');

/** The answer that this request got before; null when it is new. */
export function readAnswer(result: D1Result | undefined, repeatable: Repeatable | null): unknown {
  const [row] = (result?.results ?? []) as { request: string; answer: string }[];
  if (!row) return null;
  if (row.request !== repeatable?.request) {
    throw new ApiError(
      'bad_request',
      'This Idempotency-Key was already used for another request. Choose a new one for every change, and only send the same one again to repeat the same request',
    );
  }
  return JSON.parse(row.answer);
}

/** An answer can contain text that the user deletes for good afterwards, so it must not stay. */
export const forgetOldAnswers = (db: D1Database): D1PreparedStatement =>
  db
    .prepare('DELETE FROM remembered_answers WHERE at < ?1')
    .bind(new Date(Date.now() - REMEMBERED_FOR).toISOString());

/** Has to be stored together with the change. Otherwise one of both could get lost. */
export const rememberAnswer = (
  db: D1Database,
  { sessionId, key, request }: Repeatable,
  answer: object,
): D1PreparedStatement[] => [
  forgetOldAnswers(db),
  db
    .prepare(
      'INSERT INTO remembered_answers (session_id, key, request, answer, at) VALUES (?1, ?2, ?3, ?4, ?5)',
    )
    .bind(sessionId, key, request, JSON.stringify(answer), nowIso()),
];
