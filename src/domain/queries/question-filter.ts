import type { Id, Priority, Status } from '../entities/common';
import type { Confidence, Question } from '../entities/question';
import { matchLinks, type LinkMatch } from './link-match';
import { containsWords, queryWords } from './text';

/** 0 stands for "not rated yet". */
export type ConfidenceFilterValue = Confidence | 0;

export interface QuestionFilter {
  text: string;
  topicIds: Id[];
  topicMatch: LinkMatch;
  conceptIds: Id[];
  conceptMatch: LinkMatch;
  statuses: Status[];
  priorities: Priority[];
  confidences: ConfidenceFilterValue[];
  /** Only questions not reviewed within this many days. Never-reviewed questions match too. */
  notReviewedForDays: number | null;
  answer: 'any' | 'with' | 'without';
  archived: boolean;
}

export const EMPTY_QUESTION_FILTER: QuestionFilter = {
  text: '',
  topicIds: [],
  topicMatch: 'any',
  conceptIds: [],
  conceptMatch: 'any',
  statuses: [],
  priorities: [],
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
  const hasTopics = matchLinks(filter.topicIds, filter.topicMatch);
  const hasConcepts = matchLinks(filter.conceptIds, filter.conceptMatch);
  const staleBefore =
    filter.notReviewedForDays === null
      ? null
      : new Date(now - filter.notReviewedForDays * DAY_MS).toISOString();
  const result: Question[] = [];
  for (const question of questions) {
    if ((question.archivedAt !== null) !== filter.archived) continue;
    if (!hasTopics(question.topicIds) || !hasConcepts(question.conceptIds)) continue;
    if (filter.statuses.length > 0 && !filter.statuses.includes(question.status)) continue;
    if (filter.priorities.length > 0 && !filter.priorities.includes(question.priority)) continue;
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
