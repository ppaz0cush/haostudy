import type { Attempt, Confidence, Id } from '../entities';
import { createId, nowIso } from '../ids';
import type { Tx } from '../transaction';
import { recordReview } from './questions';

/** Below this, an attempt without a text is one that was opened and left again. */
const WORTH_CONTINUING_SECONDS = 60;

/** Whether nothing would be lost without it. Such an attempt is not offered to be continued, but used for the next one. */
const isUntouched = ({
  documentId,
  seconds,
  reviewId,
}: Pick<Attempt, 'documentId' | 'seconds' | 'reviewId'>): boolean =>
  documentId === null && reviewId === null && seconds < WORTH_CONTINUING_SECONDS;

/** Whether it waits to be continued, compared or thrown away. */
export const isUnfinished = (attempt: Attempt): boolean =>
  attempt.reviewId === null && !isUntouched(attempt);

/** Returns null when the question does not exist any more. */
export function beginAttempt(
  tx: Tx,
  { questionId, plannedMinutes }: Pick<Attempt, 'questionId' | 'plannedMinutes'>,
): Id | null {
  if (!tx.get('questions', questionId)) return null;
  const now = nowIso();
  const unused = tx
    .list('attempts')
    .find((attempt) => attempt.questionId === questionId && isUntouched(attempt));
  const attempt: Attempt = {
    id: unused?.id ?? createId('atm'),
    questionId,
    documentId: null,
    reviewId: null,
    plannedMinutes,
    seconds: 0,
    createdAt: now,
    updatedAt: now,
  };
  tx.put('attempts', attempt);
  return attempt.id;
}

export type AttemptPatch = Partial<Pick<Attempt, 'documentId' | 'plannedMinutes' | 'seconds'>>;

export function updateAttempt(tx: Tx, id: Id, patch: AttemptPatch): void {
  tx.update('attempts', id, { ...patch, updatedAt: nowIso() });
}

/** Records how it went. From now on the attempt stays with this review. Returns the review. */
export function rateAttempt(tx: Tx, id: Id, confidence: Confidence): Id | null {
  const attempt = tx.get('attempts', id);
  if (!attempt) return null;
  const reviewId = recordReview(tx, attempt.questionId, confidence);
  if (reviewId) tx.update('attempts', id, { reviewId, updatedAt: nowIso() });
  return reviewId;
}

/** Throws attempts away. Their reviews stay, because the user did recall the answer. */
export function deleteAttempts(tx: Tx, ids: readonly Id[]): void {
  for (const id of ids) tx.remove('attempts', id);
}
