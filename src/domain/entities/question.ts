import type { Archivable, EditableTimestamps, Id, IsoDateTime, Priority, Status } from './common';
import type { ExternalReference } from './concept';

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** Self-assessed recall after revealing the answer: 1 = blank, 5 = fluent. */
export const CONFIDENCE_LEVELS = [1, 2, 3, 4, 5] as const;
export type Confidence = (typeof CONFIDENCE_LEVELS)[number];

export interface Question extends EditableTimestamps, Archivable {
  id: Id;
  title: string;
  /** What to remember for the next attempt, such as a weak point. Empty when there is none. */
  note: string;
  answerDocumentId: Id | null;
  topicIds: readonly Id[];
  conceptIds: readonly Id[];
  /** Set by hand. How well the answer was recalled is the confidence. */
  status: Status;
  priority: Priority;
  /** Not shown any more since schema version 5, but kept in case the user misses it. */
  difficulty: Difficulty;
  /** Null until the question is reviewed or rated for the first time. */
  confidence: Confidence | null;
  lastReviewedAt: IsoDateTime | null;
  reviewCount: number;
  /** Where the question comes from, such as the problem at LeetCode. They are visible before the answer is. */
  references: readonly ExternalReference[];
}

/**
 * Append-only review log. The app only shows it today, but recall history cannot be
 * reconstructed later, and future spaced repetition needs it.
 */
export interface QuestionReview {
  id: Id;
  questionId: Id;
  reviewedAt: IsoDateTime;
  confidence: Confidence;
  previousConfidence: Confidence | null;
}
