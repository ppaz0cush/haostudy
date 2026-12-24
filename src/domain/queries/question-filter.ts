import type { Id, Priority } from '../entities/common';
import type { Confidence, Difficulty, Question } from '../entities/question';
import { containsWords, queryWords } from './text';

/** 0 stands for "not rated yet". */
export type ConfidenceFilterValue = Confidence | 0;

export interface QuestionFilter {
  text: string;
  topicIds: Id[];
  conceptIds: Id[];
  priorities: Priority[];
  difficulties: Difficulty[];
  confidences: ConfidenceFilterValue[];
  /** Only questions not reviewed within this many days. Never-reviewed questions match too. */
  notReviewedForDays: number | null;
  answer: 'any' | 'with' | 'without';
  archived: boolean;
}

export const EMPTY_QUESTION_FILTER: QuestionFilter = {
  text: '',
  topicIds: [],
  conceptIds: [],
  priorities: [],
  difficulties: [],
  confidences: [],
  notReviewedForDays: null,
  answer: 'any',
  archived: false,
};

const DAY_MS = 86_400_000;

/** Values inside one property are alternatives; different properties must all match. */
export function filterQuestions(
  questions: Iterable<Question>,
  filter: QuestionFilter,
  now: number = Date.now(),
): Question[] {
  const words = queryWords(filter.text);
  const topics = new Set(filter.topicIds);
  const concepts = new Set(filter.conceptIds);
  const staleBefore =
    filter.notReviewedForDays === null
      ? null
      : new Date(now - filter.notReviewedForDays * DAY_MS).toISOString();
  const result: Question[] = [];
  for (const question of questions) {
    if ((question.archivedAt !== null) !== filter.archived) continue;
    if (topics.size > 0 && !question.topicIds.some((id) => topics.has(id))) continue;
    if (concepts.size > 0 && !question.conceptIds.some((id) => concepts.has(id))) continue;
    if (filter.priorities.length > 0 && !filter.priorities.includes(question.priority)) continue;
    if (filter.difficulties.length > 0 && !filter.difficulties.includes(question.difficulty))
      continue;
    if (filter.confidences.length > 0 && !filter.confidences.includes(question.confidence ?? 0))
      continue;
    if (staleBefore && question.lastReviewedAt && question.lastReviewedAt > staleBefore) continue;
    if (
      filter.answer !== 'any' &&
      (question.answerDocumentId !== null) !== (filter.answer === 'with')
    )
      continue;
    if (words.length > 0 && !containsWords(`${question.title} ${question.note}`, words)) continue;
    result.push(question);
  }
  return result;
}
