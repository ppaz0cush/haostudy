import type { Confidence, Id, ManagedFields, Question, QuestionReview } from '../entities';
import { createId, nowIso } from '../ids';
import type { Tx } from '../transaction';

export type QuestionPatch = Partial<Omit<Question, ManagedFields>>;
export type QuestionDraft = Pick<Question, 'title'> & QuestionPatch;

export function createQuestion(tx: Tx, draft: QuestionDraft): Question {
  const now = nowIso();
  const question: Question = {
    note: '',
    answerDocumentId: null,
    topicIds: [],
    subpageIds: [],
    conceptIds: [],
    status: 'new',
    priority: 'medium',
    difficulty: 'medium',
    confidence: null,
    lastReviewedAt: null,
    reviewCount: 0,
    references: [],
    archivedAt: null,
    ...draft,
    title: draft.title.trim(),
    id: createId('qst'),
    createdAt: now,
    updatedAt: now,
    datesSetAt: null,
  };
  tx.put('questions', question);
  return question;
}

export function updateQuestions(tx: Tx, ids: readonly Id[], patch: QuestionPatch): void {
  const updatedAt = nowIso();
  for (const id of ids) tx.update('questions', id, { ...patch, updatedAt });
}

/** Topics that a question about these concepts belongs to as well. */
export const topicsOfConcepts = (tx: Tx, conceptIds: readonly Id[]): Id[] =>
  conceptIds.flatMap((id) => tx.get('concepts', id)?.topicIds ?? []);

/**
 * Sets what a question is about. The topics of a concept come with it, but only at the moment when it is linked: whoever
 * removes one of them afterwards wants the concept without it.
 */
export function linkConcepts(tx: Tx, questionId: Id, conceptIds: readonly Id[]): void {
  const question = tx.get('questions', questionId);
  if (!question) return;
  const added = conceptIds.filter((id) => !question.conceptIds.includes(id));
  const topicIds = [...new Set([...question.topicIds, ...topicsOfConcepts(tx, added)])];
  updateQuestions(tx, [questionId], { conceptIds, topicIds });
}

export function setQuestionsArchived(tx: Tx, ids: readonly Id[], archived: boolean): void {
  updateQuestions(tx, ids, { archivedAt: archived ? nowIso() : null });
}

export function deleteQuestions(tx: Tx, ids: readonly Id[]): void {
  const doomed = new Set(ids);
  for (const attempt of tx.list('attempts')) {
    if (doomed.has(attempt.questionId)) tx.remove('attempts', attempt.id);
  }
  for (const review of tx.list('questionReviews')) {
    if (doomed.has(review.questionId)) tx.remove('questionReviews', review.id);
  }
  for (const id of doomed) tx.remove('questions', id);
}

const reviewsOf = (tx: Tx, questionId: Id): QuestionReview[] =>
  tx
    .list('questionReviews')
    .filter((review) => review.questionId === questionId)
    .toSorted((a, b) => a.reviewedAt.localeCompare(b.reviewedAt));

/** Derives the number and the date of reviews from the reviews that exist. */
export function summarizeReviews(tx: Tx, questionId: Id): void {
  if (!tx.get('questions', questionId)) return;
  const reviews = reviewsOf(tx, questionId);
  tx.update('questions', questionId, {
    reviewCount: reviews.length,
    lastReviewedAt: reviews.at(-1)?.reviewedAt ?? null,
  });
}

/**
 * Records one recall attempt. This is not an edit, so `updatedAt` stays unchanged and
 * "recently modified" keeps meaning that the content changed.
 */
export function recordReview(tx: Tx, questionId: Id, confidence: Confidence): Id | null {
  const question = tx.get('questions', questionId);
  if (!question) return null;
  const now = nowIso();
  const latest = question.lastReviewedAt;
  const review: QuestionReview = {
    id: createId('rev'),
    questionId,
    // The order of reviews tells what the confidence comes from, also when the clock was set back.
    reviewedAt: latest && latest >= now ? new Date(Date.parse(latest) + 1).toISOString() : now,
    confidence,
    previousConfidence: question.confidence,
  };
  tx.put('questionReviews', review);
  tx.update('questions', questionId, { confidence });
  summarizeReviews(tx, questionId);
  return review.id;
}

/** Whoever rates again after this has recalled the answer once more. */
const CORRECTION_WINDOW = 5 * 60_000;

/**
 * Changes what the next review started from, because the one before it changes. A confidence that
 * was set by hand in between stays. Returns false when there is no next review.
 */
function passOn(tx: Tx, review: QuestionReview, confidence: Confidence | null): boolean {
  const reviews = reviewsOf(tx, review.questionId);
  const next = reviews[reviews.findIndex(({ id }) => id === review.id) + 1];
  if (next?.previousConfidence === review.confidence) {
    tx.update('questionReviews', next.id, { previousConfidence: confidence });
  }
  return Boolean(next);
}

/**
 * Changes the rating of a review, for example after pressing the wrong key. The confidence only
 * follows if this is still the latest review. Returns false when the review no longer exists or is
 * too old to be corrected; `atAnyTime` is for a user who went back to it on purpose.
 */
export function correctReview(
  tx: Tx,
  reviewId: Id,
  confidence: Confidence,
  { atAnyTime = false } = {},
): boolean {
  const review = tx.get('questionReviews', reviewId);
  if (!review) return false;
  const age = Date.now() - Date.parse(review.reviewedAt);
  if (age > CORRECTION_WINDOW && !atAnyTime) return false;
  tx.update('questionReviews', reviewId, { confidence });
  if (!passOn(tx, review, confidence)) tx.update('questions', review.questionId, { confidence });
  return true;
}

/**
 * Undoes the correction of a review, unless its rating was changed again since. Returns whether the confidence of the
 * question may go back, too: not when it says something else by now, like what a later review has found.
 */
export function takeBackCorrection(
  tx: Tx,
  original: QuestionReview,
  corrected: QuestionReview,
): boolean {
  const review = tx.get('questionReviews', corrected.id);
  if (review?.confidence !== corrected.confidence) return false;
  tx.update('questionReviews', review.id, { confidence: original.confidence });
  return !passOn(tx, review, original.confidence);
}

export const isLatestReview = (tx: Tx, { id, questionId }: QuestionReview): boolean =>
  reviewsOf(tx, questionId).at(-1)?.id === id;

/**
 * Takes a review back, as if it had never been made. A confidence set by hand since then stays, and so does an attempt
 * that was rated with it: it is not finished again.
 */
export function removeReview(tx: Tx, reviewId: Id): void {
  const review = tx.get('questionReviews', reviewId);
  if (!review) return;
  const { questionId, confidence, previousConfidence } = review;
  const wasLatest = !passOn(tx, review, previousConfidence);
  if (wasLatest && tx.get('questions', questionId)?.confidence === confidence) {
    tx.update('questions', questionId, { confidence: previousConfidence });
  }
  for (const attempt of tx.list('attempts')) {
    if (attempt.reviewId === reviewId) tx.update('attempts', attempt.id, { reviewId: null });
  }
  tx.remove('questionReviews', reviewId);
  summarizeReviews(tx, questionId);
}
