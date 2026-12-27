import type {
  Archivable,
  EditableTimestamps,
  Id,
  IsoDateTime,
  Priority,
  Status,
  Timestamps,
} from './common';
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
  /** The subpages of Questions that it was put on. */
  subpageIds: readonly Id[];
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

/**
 * A question answered as in the interview: written and drawn from memory, against the clock. It shows what the user knew
 * on that day, so it is no knowledge: the search and the tables leave it out.
 */
export interface Attempt extends Timestamps {
  id: Id;
  questionId: Id;
  /** Null as long as nothing was written. */
  documentId: Id | null;
  /**
   * The review that it was rated with. Null while it is not finished, and again when the rating was taken back. The attempt
   * knows its review and not the other way round, because most reviews have none.
   */
  reviewId: Id | null;
  /** How long the user wanted to take. Null without a limit. */
  plannedMinutes: number | null;
  /** How long it took so far. */
  seconds: number;
}
