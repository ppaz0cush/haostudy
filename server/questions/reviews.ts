import { correctReview, recordReview, removeReview, type Id } from '@/domain';
import { describeDeletion, type Deletion } from '../shared/deletion';
import { editRecord, type Editor } from '../shared/edit';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { readRecord } from '../shared/read';
import {
  CURRENT_WORKSPACE,
  isOneOf,
  select,
  type Selection,
  type Subquery,
} from '../shared/selection';
import type { RecordStep } from '../shared/steps';
import { attemptsOf, reviewsOf } from './questions';
import {
  toAttempt,
  toReview,
  type AttemptAnswer,
  type NewReview,
  type ReviewAnswer,
} from './schema';

export async function listReviews(
  db: D1Database,
  questionId: Id,
  page: PageRequest,
): Promise<Page<ReviewAnswer>> {
  await readRecord(db, 'questions', questionId);
  return listPage(db, {
    ...page,
    table: 'questionReviews',
    conditions: [reviewsOf([questionId]).condition],
    order: 't.reviewed_at DESC, t.id',
    convert: toReview,
  });
}

export async function listAttempts(
  db: D1Database,
  questionId: Id,
  page: PageRequest,
): Promise<Page<AttemptAnswer>> {
  await readRecord(db, 'questions', questionId);
  return listPage(db, {
    ...page,
    table: 'attempts',
    conditions: [attemptsOf([questionId]).condition],
    order: 't.created_at DESC, t.id',
    convert: toAttempt,
  });
}

/** Counts as practice: it sets the confidence, the date and the number of reviews of the question. */
export const newReview = (
  questionId: Id,
  { confidence }: NewReview,
): RecordStep<'questions', ReviewAnswer> => ({
  table: 'questions',
  id: questionId,
  load: [reviewsOf([questionId])],
  change: (copy) => {
    const id = recordReview(copy, questionId, confidence);
    if (!id) throw new Error('The question exists, so there has to be a review');
    return toReview(copy.found('questionReviews', id));
  },
});

export const addReview = (
  editor: Editor,
  questionId: Id,
  review: NewReview,
): Promise<ReviewAnswer> => editRecord(editor, newReview(questionId, review));

/** The question with all its reviews, because the next one starts from what this one has set, and its attempts. */
const siblingsOf = (id: Id): Selection[] => {
  const question: Subquery = {
    select: `SELECT question_id FROM question_reviews WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ?`,
    values: [id],
  };
  return [
    reviewsOf(question),
    attemptsOf(question),
    select('questions', isOneOf('t.id', question)),
  ];
};

export const changeReview = (
  editor: Editor,
  id: Id,
  { confidence }: NewReview,
): Promise<ReviewAnswer> =>
  editRecord(editor, {
    table: 'questionReviews',
    id,
    load: siblingsOf(id),
    change: (copy) => {
      correctReview(copy, id, confidence, { atAnyTime: true });
      return toReview(copy.found('questionReviews', id));
    },
  });

export const deleteReview = (editor: Editor, id: Id): Promise<Deletion> =>
  editRecord(editor, {
    table: 'questionReviews',
    id,
    load: siblingsOf(id),
    change: (copy) => {
      removeReview(copy, id);
      return describeDeletion(copy);
    },
  });
