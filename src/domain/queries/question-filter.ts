import type { Id, Priority, Status } from '../entities/common';
import type { Confidence, Question } from '../entities/question';
import {
  linkFact,
  matchConditions,
  MOST_DAYS,
  NO_CONDITIONS,
  valueFact,
  type Conditions,
  type Fact,
  type QuestionField,
} from './conditions';
import { ANY_DATE, matchesDate, type DateFilter } from './date-filter';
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
  updated: DateFilter;
  created: DateFilter;
  archived: boolean;
  advanced: Conditions<QuestionField>;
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
  updated: ANY_DATE,
  created: ANY_DATE,
  archived: false,
  advanced: NO_CONDITIONS,
};

const DAY_MS = 86_400_000;

const wordsOf = ({ title, note }: Question) => `${title} ${note}`;

/** A program could have saved any number in a view. */
const daysBefore = (now: number, days: number) =>
  new Date(now - Math.min(days, MOST_DAYS) * DAY_MS).toISOString();

const factsAt = (now: number): Record<QuestionField, Fact<Question>> => ({
  topics: linkFact(({ topicIds }) => topicIds),
  concepts: linkFact(({ conceptIds }) => conceptIds),
  status: valueFact(({ status }) => status),
  priority: valueFact(({ priority }) => priority),
  confidence: valueFact(({ confidence }) => confidence ?? 0),
  reviewed: {
    has: ([days]) => {
      const since = daysBefore(now, Number(days));
      return ({ lastReviewedAt }) => lastReviewedAt !== null && lastReviewedAt > since;
    },
    isFilled: ({ lastReviewedAt }) => lastReviewedAt !== null,
  },
  answer: { isFilled: ({ answerDocumentId }) => answerDocumentId !== null },
  words: {
    has: ([text]) => {
      const words = queryWords(String(text));
      return (question) => containsWords(wordsOf(question), words);
    },
  },
});

/** Values inside one property are alternatives; different properties must all match, and so must the advanced filter. */
export function filterQuestions(
  questions: Iterable<Question>,
  filter: QuestionFilter,
  now: number = Date.now(),
): Question[] {
  const words = queryWords(filter.text);
  const hasTopics = matchLinks(filter.topicIds, filter.topicMatch);
  const hasConcepts = matchLinks(filter.conceptIds, filter.conceptMatch);
  const staleBefore =
    filter.notReviewedForDays === null ? null : daysBefore(now, filter.notReviewedForDays);
  const meetsConditions = matchConditions(filter.advanced, factsAt(now));
  const today = new Date(now);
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
    if (!matchesDate(question.updatedAt, filter.updated, today)) continue;
    if (!matchesDate(question.createdAt, filter.created, today)) continue;
    if (words.length > 0 && !containsWords(wordsOf(question), words)) continue;
    if (!meetsConditions(question)) continue;
    result.push(question);
  }
  return result;
}
