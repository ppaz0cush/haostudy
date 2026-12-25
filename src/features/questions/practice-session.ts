import { useEntities } from '@/data';
import { nowIso, type Id, type IsoDateTime, type QuestionReview } from '@/domain';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';

/** The review is remembered, so that rating a question again corrects exactly this attempt. */
type PracticeResult = { reviewId: Id } | 'skipped';

export interface PracticeSession {
  title: string;
  questionIds: readonly Id[];
  /** Position of the current question. Equals the number of questions at the end. */
  index: number;
  results: Readonly<Record<Id, PracticeResult>>;
  startedAt: IsoDateTime;
  /** What was sketched for the current question. Only there until it is rated or skipped. */
  attempt?: string;
}

/**
 * One session at a time, the same in every tab. It survives a reload, so an interrupted revision can be
 * continued.
 */
export const usePracticeSession = createPersistedStore<{ session: PracticeSession | null }>(
  'practice-session',
  {
    // What was rated is saved as reviews, so nothing but the place in the list depends on this.
    session: z
      .object({
        title: z.string(),
        questionIds: z.array(z.string()),
        index: z.number(),
        results: z.record(
          z.string(),
          z.union([z.literal('skipped'), z.object({ reviewId: z.string() })]),
        ),
        startedAt: z.string(),
        attempt: z.string().optional(),
      })
      .nullable()
      .catch(null),
  },
  { syncTabs: true },
);

/**
 * The reviews that were made in a session and still exist, by question. A rating can be undone, corrected
 * or removed elsewhere, so what the session shows comes from the review itself.
 */
export function useSessionReviews({ results }: PracticeSession): Map<Id, QuestionReview> {
  const reviews = useEntities((state) => state.questionReviews);
  const made = new Map<Id, QuestionReview>();
  for (const [questionId, result] of Object.entries(results)) {
    const review = result === 'skipped' ? undefined : reviews.get(result.reviewId);
    if (review) made.set(questionId, review);
  }
  return made;
}

export function startPractice(title: string, questionIds: readonly Id[]): void {
  usePracticeSession.setState({
    session: { title, questionIds, index: 0, results: {}, startedAt: nowIso() },
  });
}

export function sketchAttempt(attempt: string): void {
  usePracticeSession.setState(({ session }) =>
    session ? { session: { ...session, attempt } } : {},
  );
}

/** Notes how the current question went and moves on to the next one. */
export function finishQuestion(result: PracticeResult): void {
  usePracticeSession.setState(({ session }) => {
    const id = session?.questionIds[session.index];
    if (!session || !id) return {};
    // Skipping a question that was rated before must not erase the rating.
    const outcome = result === 'skipped' ? (session.results[id] ?? result) : result;
    return {
      session: {
        ...session,
        index: session.index + 1,
        results: { ...session.results, [id]: outcome },
        attempt: '',
      },
    };
  });
}

export function previousQuestion(): void {
  usePracticeSession.setState(({ session }) =>
    session && session.index > 0
      ? { session: { ...session, index: session.index - 1, attempt: '' } }
      : {},
  );
}
