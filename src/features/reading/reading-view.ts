import type { Id } from '@/domain';
import type { DrawingPosition } from '@/features/drawings';
import { IS_WIKI } from '@/shared/config/space';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';

/** In percent of the page. */
export const DIVIDER = { min: 20, max: 56, initial: 33 };

/** In pixels. */
export const NOTE_WIDTH = { min: 280, max: 720, defaultWidth: 400 };

export const useReader = createPersistedStore<{
  left: 'outline' | 'notes';
  divider: number;
  noteWidth: number;
  foldedSections: readonly Id[];
  /** In every text: only the headings and the chosen section, nothing around them. */
  onlySection: boolean;
  /** In every text, with its headings and diagrams together. */
  isEditing: boolean;
}>('reader', {
  // The Wiki is for reading. Elsewhere, a text is written as soon as it is open.
  left: z.enum(['outline', 'notes']).catch(IS_WIKI ? 'outline' : 'notes'),
  divider: z.number().min(DIVIDER.min).max(DIVIDER.max).catch(DIVIDER.initial),
  noteWidth: z.number().min(NOTE_WIDTH.min).max(NOTE_WIDTH.max).catch(NOTE_WIDTH.defaultWidth),
  foldedSections: z.array(z.string()).catch([]),
  onlySection: z.boolean().catch(false),
  isEditing: z.boolean().catch(!IS_WIKI),
});

export const toggleOnlySection = (): void =>
  useReader.setState(({ onlySection }) => ({ onlySection: !onlySection }));

export const setEditing = (isEditing: boolean): void => useReader.setState({ isEditing });

export const useIsEditing = (): boolean => useReader((state) => state.isEditing);

/** Each layer resumes at the position and zoom it was left at. */
export const useLayerViews = createPersistedStore<{ byLayer: Record<Id, DrawingPosition> }>(
  'layer-views',
  {
    byLayer: z
      .record(z.string(), z.object({ x: z.number(), y: z.number(), zoom: z.number() }))
      .catch({}),
  },
  { syncTabs: true },
);
