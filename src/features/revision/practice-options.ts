import type { PracticeOptions } from '@/domain';
import { createPersistedStore } from '@/shared/lib/persisted-store';

/** The choices for the next session, remembered from the last one. */
export const usePracticeOptions = createPersistedStore<PracticeOptions>('practice-options', {
  topicIds: [],
  focus: 'weak',
  order: 'weakest',
  limit: 20,
});
