import { nowIso, type Confidence, type Id, type IsoDateTime } from '@/domain';
import { createPersistedStore } from '@/shared/lib/persisted-store';

export interface PracticeSession {
  title: string;
  questionIds: readonly Id[];
  /** Position of the current question. Equals the number of questions at the end. */
  index: number;
  results: Readonly<Record<Id, Confidence | 'skipped'>>;
  startedAt: IsoDateTime;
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
