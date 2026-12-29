import type { Id } from '@/domain';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';

/** Each board resumes at the position and zoom it was left at. */
export const useViewports = createPersistedStore<{
  byBoard: Record<Id, { x: number; y: number; zoom: number }>;
}>(
  'board-viewports',
  {
    byBoard: z
      .record(z.string(), z.object({ x: z.number(), y: z.number(), zoom: z.number() }))
      .catch({}),
  },
  // Each tab stores the views of all boards, so it has to know those from other tabs.
  { syncTabs: true },
);
