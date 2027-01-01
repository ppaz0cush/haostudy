import type { Id } from '@/domain';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';
import type { DrawingView } from './engine';

/** Each knowledge graph resumes at the position and zoom it was left at on the full screen. */
export const useViewports = createPersistedStore<{ byDrawing: Record<Id, DrawingView> }>(
  'drawing-viewports',
  {
    byDrawing: z
      .record(z.string(), z.object({ x: z.number(), y: z.number(), zoom: z.number() }))
      .catch({}),
  },
  // Each tab stores the views of all drawings, so it has to know those from other tabs.
  { syncTabs: true },
);

export const rememberView = (id: Id, view: DrawingView): void =>
  useViewports.setState(({ byDrawing }) => ({ byDrawing: { ...byDrawing, [id]: view } }));
