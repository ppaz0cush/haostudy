import type { Confidence, Id, Question, QuestionReview } from '../entities';
import { createId, nowIso } from '../ids';
import type { Tx } from '../transaction';

export type QuestionPatch = Partial<Omit<Question, 'id' | 'createdAt' | 'updatedAt'>>;
export type QuestionDraft = Pick<Question, 'title'> & QuestionPatch;

export function createQuestion(tx: Tx, draft: QuestionDraft): Question {
  const now = nowIso();
  const question: Question = {
    answerDocumentId: null,
    topicIds: [],
    conceptIds: [],
    priority: 'medium',
    difficulty: 'medium',
    confidence: null,
    lastReviewedAt: null,
    reviewCount: 0,
    archivedAt: null,
    ...draft,
    title: draft.title.trim(),
    id: createId('qst'),
    createdAt: now,
    updatedAt: now,
  };
  tx.put('questions', question);
  return question;
}

export function updateQuestions(tx: Tx, ids: readonly Id[], patch: QuestionPatch): void {
  const updatedAt = nowIso();
  for (const id of ids) tx.update('questions', id, { ...patch, updatedAt });
}

export function setQuestionsArchived(tx: Tx, ids: readonly Id[], archived: boolean): void {
  updateQuestions(tx, ids, { archivedAt: archived ? nowIso() : null });
}

export function deleteQuestions(tx: Tx, ids: readonly Id[]): void {
  const doomed = new Set(ids);
  for (const review of tx.list('questionReviews')) {
    if (doomed.has(review.questionId)) tx.remove('questionReviews', review.id);
  }
  for (const id of doomed) tx.remove('questions', id);
}

/**
 * Records one recall attempt. This is not an edit, so `updatedAt` stays unchanged and
 * "recently modified" keeps meaning that the content changed.
 */
export function recordReview(tx: Tx, id: Id, confidence: Confidence): void {
  const question = tx.get('questions', id);
  if (!question) return;
  const now = nowIso();
  tx.put('questionReviews', {
    id: createId('rev'),
    questionId: id,
    reviewedAt: now,
    confidence,
    previousConfidence: question.confidence,
  });
  tx.update('questions', id, {
    confidence,
    lastReviewedAt: now,
    reviewCount: question.reviewCount + 1,
  });
}

/** Changes the rating of the latest review, for example after pressing the wrong key. */
export function correctReview(tx: Tx, id: Id, confidence: Confidence): void {
  let latest: QuestionReview | undefined;
  for (const review of tx.list('questionReviews')) {
    if (review.questionId === id && (!latest || review.reviewedAt > latest.reviewedAt)) {
      latest = review;
    }
  }
  if (!latest) return;
  tx.update('questionReviews', latest.id, { confidence });
  tx.update('questions', id, { confidence });
}
