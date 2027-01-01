import type { Id, IsoDateTime, Timestamps } from './common';

/** How well the user knew it, from the weakest to the best. */
export const RATINGS = ['no', 'partly', 'good'] as const;
export type Rating = (typeof RATINGS)[number];

/** One time that the user has practiced a concept. All of them stay, and the concept has a summary of them (`summarizeResults`). */
export interface PracticeResult extends Timestamps {
  id: Id;
  conceptId: Id;
  practicedAt: IsoDateTime;
  rating: Rating;
  /** What the last result was before. */
  previousRating: Rating | null;
}
