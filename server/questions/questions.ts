import {
  CONFIDENCE_LEVELS,
  createQuestion,
  deleteQuestions,
  isWeak,
  updateQuestions,
  type Id,
  type QuestionField,
} from '@/domain';
import { firstText } from '../documents/new-text';
import { textOf, toDocument } from '../documents/read';
import { targetOf } from '../documents/target';
import { conceptRefAsJson } from '../shared/concept-ref';
import { prepareTexts } from '../search/texts';
import {
  asksForWords,
  hasWords,
  linkSql,
  meetsConditions,
  valueSql,
  type SqlFact,
} from '../shared/conditions';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import {
  acceptReferences,
  changeArchived,
  changeDates,
  hasOneOf,
  hasState,
  ORDERS,
} from '../shared/fields';
import { listPage, type Page } from '../shared/pages';
import { read } from '../shared/read';
import { notFound, requireReferences, requireSubpages } from '../shared/references';
import {
  belongsTo,
  matchesLinks,
  type Condition,
  none,
  refersTo,
  select,
  type Subquery,
  withIds,
} from '../shared/selection';
import type { RecordStep, Step } from '../shared/steps';
import { differing } from '../shared/working-copy';
import {
  toQuestion,
  toReview,
  type NewQuestion,
  type QuestionAnswer,
  type QuestionChange,
  type QuestionDetail,
  type QuestionFilter,
  type QuestionPart,
} from './schema';

const NEEDS_PRACTICE = [0, ...CONFIDENCE_LEVELS.filter((confidence) => isWeak({ confidence }))];

const DAY = 86_400_000;

const notReviewedFor = (days: number): Condition => ({
  sql: 't.last_reviewed_at IS NULL OR t.last_reviewed_at <= ?',
  values: [new Date(Date.now() - days * DAY).toISOString()],
});

const IS_ANSWERED: Condition = { sql: 't.answer_document_id IS NOT NULL', values: [] };

const FACTS: Record<QuestionField, SqlFact> = {
  topics: linkSql('questions', 'topicIds'),
  concepts: linkSql('questions', 'conceptIds'),
  status: valueSql('t.status'),
  priority: valueSql('t.priority'),
  confidence: valueSql('coalesce(t.confidence, 0)'),
  reviewed: {
    has: ([days]) => ({
      sql: 't.last_reviewed_at > ?',
      values: [new Date(Date.now() - Number(days) * DAY).toISOString()],
    }),
    isFilled: { sql: 't.last_reviewed_at IS NOT NULL', values: [] },
  },
  answer: { isFilled: IS_ANSWERED },
  words: { has: ([text]) => hasWords('questions', String(text)) },
};

const QUESTION_ORDERS = {
  ...ORDERS,
  practice: `coalesce(t.confidence, 0), CASE t.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
    coalesce(t.last_reviewed_at, ''), t.id`,
};

/** The conditions are those of the filters in the app, see `filterQuestions`. */
export async function listQuestions(
  db: D1Database,
  { sort, ...filter }: QuestionFilter,
): Promise<Page<QuestionAnswer>> {
  const asksWords = filter.text || asksForWords(filter.advanced);
  const isComplete = !asksWords || (await prepareTexts(db));
  const { confidence, needsPractice, notReviewedForDays, answer } = filter;
  return listPage(db, {
    limit: filter.limit,
    offset: filter.offset,
    table: 'questions',
    isComplete,
    conditions: [
      ...hasState(filter.archived),
      ...(filter.subpageId ? [refersTo('questions', 'subpageIds', [filter.subpageId])] : []),
      ...matchesLinks('questions', 'topicIds', filter.topicIds, filter.topicMatch),
      ...matchesLinks('questions', 'conceptIds', filter.conceptIds, filter.conceptMatch),
      ...hasOneOf('t.status', filter.status),
      ...hasOneOf('t.priority', filter.priority),
      ...hasOneOf('coalesce(t.confidence, 0)', confidence?.map(Number)),
      ...(needsPractice ? hasOneOf('coalesce(t.confidence, 0)', NEEDS_PRACTICE) : []),
      ...(notReviewedForDays === undefined ? [] : [notReviewedFor(notReviewedForDays)]),
      ...(answer === 'any'
        ? []
        : [{ ...IS_ANSWERED, sql: `${answer === 'with' ? '' : 'NOT '}${IS_ANSWERED.sql}` }]),
      ...(filter.text ? [hasWords('questions', filter.text)] : []),
      ...meetsConditions(filter.advanced, FACTS),
    ],
    order: QUESTION_ORDERS[sort],
    convert: toQuestion,
  });
}

/** As JSON, in the order in which the user has put them. */
const CONCEPTS = `(SELECT json_group_array(${conceptRefAsJson('c')} ORDER BY q.position)
  FROM question_concepts q JOIN concepts c ON c.workspace_id = q.workspace_id AND c.id = q.concept_id
  WHERE q.workspace_id = t.workspace_id AND q.question_id = t.id)`;

export async function getQuestion(
  db: D1Database,
  id: Id,
  include: readonly QuestionPart[],
): Promise<QuestionDetail> {
  const { questions, documents, reviews } = await read(db, {
    questions: { ...withIds('questions', [id]), also: { concepts: CONCEPTS } },
    documents: include.includes('answer') ? targetOf(id).documents : none('documents'),
    reviews: include.includes('reviews') ? reviewsOf([id]) : none('questionReviews'),
  });
  const [question] = questions;
  if (!question) throw notFound('questions', id);
  return {
    ...toQuestion(question),
    ...(include.includes('answer') && {
      answer: toDocument(textOf(id, { documents, questions })),
    }),
    ...(include.includes('reviews') && { reviews: reviews.map(toReview) }),
    ...(include.includes('concepts') && {
      concepts: JSON.parse(question.also.concepts ?? '[]') as QuestionDetail['concepts'],
    }),
  };
}

export const reviewsOf = (questionIds: readonly Id[] | Subquery) =>
  select(
    'questionReviews',
    belongsTo(questionIds, 'question_reviews_by_question'),
    'ORDER BY t.reviewed_at DESC',
  );

export const attemptsOf = (questionIds: readonly Id[] | Subquery) =>
  select(
    'attempts',
    belongsTo(questionIds, 'attempts_by_question'),
    'ORDER BY t.created_at DESC, t.id',
  );

export function newQuestion({ answer, references, ...draft }: NewQuestion): Step<QuestionAnswer> {
  const text = firstText(answer);
  const accepted = acceptReferences(references);
  return {
    load: [
      none('questions'),
      withIds('topics', draft.topicIds),
      withIds('subpages', draft.subpageIds),
      withIds('concepts', draft.conceptIds),
      ...text.load,
    ],
    change: (copy) => {
      requireReferences(copy, 'topics', 'body.topicIds', draft.topicIds);
      requireSubpages(copy, 'questions', draft.subpageIds);
      requireReferences(copy, 'concepts', 'body.conceptIds', draft.conceptIds);
      const { id } = createQuestion(copy, { ...draft, ...(accepted && { references: accepted }) });
      text.write(copy, 'questions', id);
      return toQuestion(copy.found('questions', id));
    },
  };
}

export const addQuestion = (editor: Editor, draft: NewQuestion): Promise<QuestionAnswer> =>
  edit(editor, newQuestion(draft));

export const questionChange = (
  id: Id,
  { archived, createdAt, updatedAt, references, ...content }: QuestionChange,
): RecordStep<'questions', QuestionAnswer> => ({
  table: 'questions',
  id,
  load: [
    withIds('topics', content.topicIds),
    withIds('subpages', content.subpageIds),
    withIds('concepts', content.conceptIds),
  ],
  change: (copy, question) => {
    requireReferences(copy, 'topics', 'body.topicIds', content.topicIds);
    requireSubpages(copy, 'questions', content.subpageIds);
    requireReferences(copy, 'concepts', 'body.conceptIds', content.conceptIds);
    const patch = differing(question, {
      ...content,
      references: acceptReferences(references, question.references),
    });
    if (patch) updateQuestions(copy, [id], patch);
    changeArchived(copy, 'questions', id, archived);
    changeDates(copy, 'questions', id, { createdAt, updatedAt });
    return toQuestion(copy.found('questions', id));
  },
});

export const changeQuestion = (
  editor: Editor,
  id: Id,
  change: QuestionChange,
): Promise<QuestionAnswer> => editRecord(editor, questionChange(id, change));

export const removalOfQuestions = (ids: readonly Id[]): Removal => ({
  load: [reviewsOf(ids), attemptsOf(ids)],
  change: (copy) => deleteQuestions(copy, ids),
});

export const removeQuestion = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'questions', id, removalOfQuestions([id]));
