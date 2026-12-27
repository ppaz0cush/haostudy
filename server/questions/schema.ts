import { z } from '@hono/zod-openapi';
import { CONFIDENCE_LEVELS, MOST_DAYS, QUESTION_FIELDS } from '@/domain';
import { documentSchema, newTextSchema } from '../documents/schema';
import {
  dates,
  foundPageOf,
  idList,
  includeQuery,
  listOf,
  named,
  pageOf,
  pageQuery,
  versionField,
} from '../http/schemas';
import { conceptRefSchema } from '../shared/concept-ref';
import {
  archivedAtField,
  archivedFilter,
  changeOfDates,
  changeOfState,
  priorityField,
  priorityFilter,
  referenceSchema,
  sentReferenceSchema,
  statusField,
  statusFilter,
  linkMatch,
  subpageFilter,
  subpageIdsField,
  topicFilter,
  topicIdsField,
} from '../shared/fields';
import { advancedFilter, wordsFilter } from '../shared/conditions';
import type { Complete, Found } from '../shared/selection';

const SCALE = '1 blank, 2 weak, 3 partial, 4 good, 5 fluent';
const confidenceField = z.literal(CONFIDENCE_LEVELS).meta({
  description: `How well the user could answer without looking: ${SCALE}`,
});

const content = {
  title: z.string().trim().min(1).meta({ description: 'The question itself' }),
  note: z.string().meta({
    description: 'What the user wants to remember for the next attempt, such as a weak point',
  }),
  topicIds: topicIdsField,
  subpageIds: subpageIdsField,
  conceptIds: idList.meta({
    description:
      'The concepts that it is about. The list is replaced as a whole, so send all of them',
  }),
  status: statusField,
  priority: priorityField,
};
const REFERENCES =
  'Addresses outside of HaoStudy that the question comes from, such as the problem at LeetCode. The user sees them before the answer';
const references = z.array(sentReferenceSchema).meta({
  description: `${REFERENCES}. The list is replaced as a whole, so send all of them`,
});
const confidence = confidenceField.nullable().meta({
  description: `How well the user could answer the last time: ${SCALE}. Null: not rated yet. Below 4, the question needs practice`,
});

export const questionSchema = named(
  'Question',
  z
    .object({
      id: z.string(),
      version: versionField,
      ...content,
      references: z.array(referenceSchema).meta({ description: REFERENCES }),
      confidence,
      lastReviewedAt: z.iso.datetime().nullable(),
      reviewCount: z.int().meta({ description: 'How often the user has practiced it' }),
      answerDocumentId: z.string().nullable().meta({
        description:
          'The id of the text with the answer; null if there is none. GET /documents/{id} also takes the id of the question',
      }),
      archivedAt: archivedAtField,
      ...dates,
    })
    .meta({
      description:
        'A question that the user practices for interviews. The answer is a text of its own',
    }),
  {
    id: 'qst_stale_reads',
    version: '412-3f9a1c07',
    title: 'When does cache-aside return old data?',
    note: 'Forgot the race between a read and a write',
    topicIds: ['top_caching'],
    subpageIds: [],
    conceptIds: ['cpt_cache_aside'],
    status: 'learning',
    priority: 'high',
    references: [{ id: 'ref_01', title: 'Design a cache', url: 'https://example.com/cache' }],
    confidence: 2,
    lastReviewedAt: '2026-12-18T08:12:40.000Z',
    reviewCount: 3,
    answerDocumentId: 'doc_qst_stale_reads',
    archivedAt: null,
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type QuestionAnswer = z.output<typeof questionSchema>;
export const questionPageSchema = foundPageOf(questionSchema);

export const questionQuery = z.strictObject({
  text: wordsFilter,
  topicIds: topicFilter,
  topicMatch: linkMatch('topicIds'),
  subpageId: subpageFilter,
  conceptIds: listOf(z.string(), 'Ids of concepts that the question is about'),
  conceptMatch: linkMatch('conceptIds'),
  status: statusFilter,
  priority: priorityFilter,
  confidence: listOf(
    z.enum(['0', '1', '2', '3', '4', '5']),
    `How well the user could answer: ${SCALE}, 0 not rated yet`,
  ),
  needsPractice: z.enum(['true']).optional().meta({
    description: 'true: only questions that are not rated yet or have a confidence below 4',
  }),
  notReviewedForDays: z.coerce.number().int().min(0).max(MOST_DAYS).optional().meta({
    description: 'Only questions that were not practiced within this many days, or never',
  }),
  answer: z.enum(['any', 'with', 'without']).default('any').meta({
    description: 'Whether there is a text with the answer',
  }),
  archived: archivedFilter,
  advanced: advancedFilter(QUESTION_FIELDS),
  sort: z.enum(['modified', 'created', 'title', 'practice']).default('modified').meta({
    description:
      'modified and created: the newest first. practice: what the user knows least first, then by priority and by how long ago it was practiced',
  }),
  ...pageQuery,
});
export type QuestionFilter = z.output<typeof questionQuery>;

const PARTS = ['answer', 'reviews', 'concepts'] as const;
export type QuestionPart = (typeof PARTS)[number];
export const questionParts = z.strictObject(includeQuery(PARTS));

export const reviewSchema = named(
  'Review',
  z
    .object({
      id: z.string(),
      version: versionField,
      questionId: z.string(),
      reviewedAt: z.iso.datetime(),
      confidence: confidenceField,
      previousConfidence: confidenceField.nullable().meta({
        description: 'What it was before; null if it was not rated yet',
      }),
    })
    .meta({ description: 'One time that the user has practiced a question' }),
  {
    id: 'rev_01',
    version: '398-3f9a1c07',
    questionId: 'qst_stale_reads',
    reviewedAt: '2026-12-18T08:12:40.000Z',
    confidence: 2,
    previousConfidence: null,
  },
);
export type ReviewAnswer = z.output<typeof reviewSchema>;
export const reviewPageSchema = pageOf(reviewSchema);

export const newReviewSchema = named('NewReview', z.strictObject({ confidence: confidenceField }), {
  confidence: 4,
});
export type NewReview = z.output<typeof newReviewSchema>;

export const attemptSchema = named(
  'Attempt',
  z
    .object({
      id: z.string(),
      version: versionField,
      questionId: z.string(),
      documentId: z.string().nullable().meta({
        description:
          'What the user has written: GET /documents/{id}. Null when there is nothing. It can only be read',
      }),
      reviewId: z.string().nullable().meta({
        description: 'The review that says how well it went. Null: the user has not finished it',
      }),
      plannedMinutes: z.int().nullable().meta({
        description: 'How long the user wanted to take. Null: without a limit',
      }),
      seconds: z.int().meta({ description: 'How long it has taken' }),
      createdAt: z.iso.datetime(),
      updatedAt: z.iso.datetime(),
    })
    .meta({
      description:
        'A question that the user has answered from memory, in writing and against the clock, as in an interview',
    }),
  {
    id: 'atm_01',
    version: '398-3f9a1c07',
    questionId: 'qst_stale_reads',
    documentId: 'doc_atm_01',
    reviewId: 'rev_01',
    plannedMinutes: 45,
    seconds: 2460,
    createdAt: '2026-12-18T07:31:02.000Z',
    updatedAt: '2026-12-18T08:12:40.000Z',
  },
);
export type AttemptAnswer = z.output<typeof attemptSchema>;
export const attemptPageSchema = pageOf(attemptSchema);

export const questionDetailSchema = named(
  'QuestionDetail',
  questionSchema.extend({
    answer: documentSchema.nullable().optional().meta({ description: 'Null if there is none' }),
    reviews: z.array(reviewSchema).optional().meta({ description: 'The newest first' }),
    concepts: z.array(conceptRefSchema).optional().meta({ description: 'What it is about' }),
  }),
  {
    ...(questionSchema.meta()?.example as QuestionAnswer),
    answer: null,
    reviews: [],
    concepts: [{ id: 'cpt_cache_aside', title: 'Cache-aside', archivedAt: null }],
  },
);
export type QuestionDetail = z.output<typeof questionDetailSchema>;

export const newQuestionSchema = named(
  'NewQuestion',
  z
    .strictObject({ ...content, references })
    .partial()
    .extend({ title: content.title, answer: newTextSchema.optional() }),
  {
    title: 'When does cache-aside return old data?',
    conceptIds: ['cpt_cache_aside'],
    topicIds: ['top_caching'],
    answer: { markdown: 'When a read misses while somebody else writes.' },
  },
);
export type NewQuestion = z.output<typeof newQuestionSchema>;

export const questionChangeSchema = named(
  'QuestionChange',
  z
    .strictObject({ ...content, references, confidence, ...changeOfState, ...changeOfDates })
    .partial()
    .meta({
      description:
        'Only what is sent changes. To record that the user has practiced, create a review instead of setting the confidence. The answer is changed at /documents/{id}',
    }),
  { note: 'Forgot the race between a read and a write', priority: 'high' },
);
export type QuestionChange = z.output<typeof questionChangeSchema>;

export const toQuestion = ({ version, value }: Found<'questions'>): QuestionAnswer =>
  ({
    id: value.id,
    version,
    title: value.title,
    note: value.note,
    topicIds: [...value.topicIds],
    subpageIds: [...value.subpageIds],
    conceptIds: [...value.conceptIds],
    status: value.status,
    priority: value.priority,
    references: value.references.map(({ id, title, url }) => ({ id, title, url })),
    confidence: value.confidence,
    lastReviewedAt: value.lastReviewedAt,
    reviewCount: value.reviewCount,
    answerDocumentId: value.answerDocumentId,
    archivedAt: value.archivedAt,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  }) satisfies Complete<'questions', 'datesSetAt' | 'difficulty'>;

export const toReview = ({ version, value }: Found<'questionReviews'>): ReviewAnswer => {
  const { id, questionId, reviewedAt, confidence: level, previousConfidence } = value;
  return {
    id,
    version,
    questionId,
    reviewedAt,
    confidence: level,
    previousConfidence,
  } satisfies Complete<'questionReviews'>;
};

export const toAttempt = ({ version, value }: Found<'attempts'>): AttemptAnswer =>
  ({
    id: value.id,
    version,
    questionId: value.questionId,
    documentId: value.documentId,
    reviewId: value.reviewId,
    plannedMinutes: value.plannedMinutes,
    seconds: value.seconds,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  }) satisfies Complete<'attempts'>;
