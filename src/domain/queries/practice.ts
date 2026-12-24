import { PRIORITIES, type Id, type IsoDateTime } from '../entities/common';
import type { Confidence, Question } from '../entities/question';

/** Which questions a practice session is about. */
export const PRACTICE_FOCUSES = ['weak', 'stale', 'important', 'all'] as const;
export type PracticeFocus = (typeof PRACTICE_FOCUSES)[number];

export const PRACTICE_ORDERS = ['weakest', 'oldest', 'random'] as const;
export type PracticeOrder = (typeof PRACTICE_ORDERS)[number];

export interface PracticeOptions {
  /** Empty means every topic. */
  topicIds: readonly Id[];
  focus: PracticeFocus;
  order: PracticeOrder;
  /** Null means no limit. */
  limit: number | null;
}

/** Recall below this level needs more practice. */
export const GOOD_CONFIDENCE: Confidence = 4;
export const STALE_AFTER_DAYS = 14;

const DAY_MS = 86_400_000;

export const isWeak = ({ confidence }: Pick<Question, 'confidence'>): boolean =>
  confidence === null || confidence < GOOD_CONFIDENCE;

/** All questions that fit, in the order to practice them. Apply `limit` to the result. */
export function questionsForPractice(
  questions: Iterable<Question>,
  { topicIds, focus, order }: Omit<PracticeOptions, 'limit'>,
  { now = Date.now(), random = Math.random }: { now?: number; random?: () => number } = {},
): Question[] {
  const topics = new Set(topicIds);
  const staleBefore = new Date(now - STALE_AFTER_DAYS * DAY_MS).toISOString();
  const fits: Record<PracticeFocus, (question: Question) => boolean> = {
    weak: isWeak,
    stale: ({ lastReviewedAt }) => lastReviewedAt === null || lastReviewedAt < staleBefore,
    important: ({ priority }) => priority === 'high',
    all: () => true,
  };
  const result = [...questions].filter(
    (question) =>
      question.archivedAt === null &&
      (topics.size === 0 || question.topicIds.some((id) => topics.has(id))) &&
      fits[focus](question),
  );
  // Shuffling first mixes the topics among questions that are otherwise equal.
  const shuffled = shuffle(result, random);
  const byAge = (a: Question, b: Question) =>
    (a.lastReviewedAt ?? '').localeCompare(b.lastReviewedAt ?? '');
  const byWeakness = (a: Question, b: Question) =>
    (a.confidence ?? 0) - (b.confidence ?? 0) ||
    PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) ||
    byAge(a, b);
  switch (order) {
    case 'random':
      return shuffled;
    case 'oldest':
      return shuffled.toSorted(byAge);
    case 'weakest':
      return shuffled.toSorted(byWeakness);
  }
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}

export interface Readiness {
  total: number;
  /** Number of questions by confidence; 0 stands for "not rated yet". */
  byConfidence: Record<Confidence | 0, number>;
  weak: number;
  lastReviewedAt: IsoDateTime | null;
}

/** How well a set of questions is known. */
export function readinessOf(questions: Iterable<Question>): Readiness {
  const readiness: Readiness = {
    total: 0,
    byConfidence: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    weak: 0,
    lastReviewedAt: null,
  };
  for (const question of questions) {
    readiness.total++;
    readiness.byConfidence[question.confidence ?? 0]++;
    if (isWeak(question)) readiness.weak++;
    const { lastReviewedAt } = question;
    if (lastReviewedAt && lastReviewedAt > (readiness.lastReviewedAt ?? '')) {
      readiness.lastReviewedAt = lastReviewedAt;
    }
  }
  return readiness;
}
