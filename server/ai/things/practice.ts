import { getQuestion } from '../../questions/questions';
import { listAttempts } from '../../questions/reviews';
import { toAttempt, toReview } from '../../questions/schema';
import { readRecord } from '../../shared/read';
import { PATHS } from '../addresses';
import { mentionsOf } from './knowledge';
import { fieldsOf, markdownOf, namesOf, paragraphs, type Reader } from './thing';

export const readQuestion: Reader = async ({ DB: db }, id) => {
  const [question, attempts, mentionedBy] = await Promise.all([
    getQuestion(db, id, ['answer', 'reviews', 'concepts']),
    listAttempts(db, id, { limit: 20, offset: 0 }),
    mentionsOf(db, id),
  ]);
  const { answer, reviews = [], concepts = [], ...rest } = question;
  const { title, topicIds, subpageIds, conceptIds: _, ...fields } = fieldsOf(rest);
  const [topics, subpages] = await Promise.all([
    namesOf(db, 'topics', topicIds),
    namesOf(db, 'subpages', subpageIds),
  ]);
  return {
    title,
    text: paragraphs(
      fields.note && `What the user wants to remember for the next attempt: ${fields.note}`,
      answer?.markdown,
    ),
    path: PATHS.question(id),
    fields: { ...fields, topics, subpages },
    lists: {
      concepts: { items: concepts, rest: 'list_records with `kind` concepts finds them' },
      reviews: {
        items: reviews.map(({ id: reviewId, reviewedAt, confidence, previousConfidence }) => ({
          id: reviewId,
          reviewedAt,
          confidence,
          previousConfidence,
        })),
        rest: 'list_records with `kind` reviews and `questionId`',
      },
      attempts: {
        items: attempts.items.map(fieldsOf),
        total: attempts.total,
        rest: 'list_records with `kind` attempts and `questionId`',
      },
      mentionedBy,
    },
  };
};

export const readReview: Reader = async ({ DB: db }, id) => {
  const review = fieldsOf(toReview(await readRecord(db, 'questionReviews', id)));
  const question = await getQuestion(db, review.questionId, []);
  return {
    title: question.title,
    text: `The user has practiced this question on ${review.reviewedAt}, with a confidence of ${review.confidence} from 1 (blank) to 5 (fluent).`,
    path: PATHS.question(question.id),
    fields: review,
  };
};

export const readAttempt: Reader = async ({ DB: db }, id) => {
  const attempt = fieldsOf(toAttempt(await readRecord(db, 'attempts', id)));
  const [question, text] = await Promise.all([
    getQuestion(db, attempt.questionId, ['reviews']),
    markdownOf(db, id),
  ]);
  const review = question.reviews?.find((one) => one.id === attempt.reviewId);
  return {
    title: question.title,
    text,
    path: PATHS.attempt(question.id, id),
    fields: { ...attempt, confidence: review?.confidence ?? null },
  };
};
