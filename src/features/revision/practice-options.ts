import { PRACTICE_FOCUSES, PRACTICE_ORDERS, type PracticeOptions } from '@/domain';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';

/** The choices for the next session, remembered from the last one. */
export const usePracticeOptions = createPersistedStore<PracticeOptions>('practice-options', {
  topicIds: z.array(z.string()).catch([]),
  focus: z.enum(PRACTICE_FOCUSES).catch('weak'),
  order: z.enum(PRACTICE_ORDERS).catch('weakest'),
  limit: z.number().nullable().catch(20),
});
