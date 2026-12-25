import { nowIso, type Confidence, type Id, type IsoDateTime } from '@/domain';
import { createPersistedStore } from '@/shared/lib/persisted-store';

/** The review is remembered, so that rating a question again corrects exactly this attempt. */
type PracticeResult = { confidence: Confidence; reviewId: Id } | 'skipped';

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

/** One session at a time. It survives a reload, so an interrupted revision can be continued. */
export const usePracticeSession = createPersistedStore<{ session: PracticeSession | null }>(
  'practice-session',
  { session: null },
);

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
